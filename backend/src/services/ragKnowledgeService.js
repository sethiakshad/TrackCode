const axios = require('axios');
const prisma = require('../config/prisma');
const { analyticsCache } = require('../utils/cache');

/**
 * RAG Knowledge Base & Telemetry Retrieval Service for TrackCode AI Coach.
 *
 * Aggregates verified data across:
 * 1. Platform Profiles (LeetCode, Codeforces, GitHub)
 * 2. Topic Mastery & Acceptance Rates
 * 3. Past Submissions (DB problem history + cached recent LeetCode/Codeforces submissions)
 * 4. Contest History & Rating Progression
 * 5. GitHub Repositories & Commit Activity
 * 6. Daily/Weekly Activity Streaks & Active Goals
 */
class RagKnowledgeService {
  /**
   * Fetches recent submissions from LeetCode GraphQL and Codeforces API with short timeouts
   * and 10-minute in-memory caching so RAG context includes concrete submission telemetry.
   */
  async _fetchRecentPlatformSubmissions(userId, leetcodeUsername, codeforcesUsername) {
    if (process.env.NODE_ENV === 'test') {
      return { leetcode: [], codeforces: [] };
    }

    const cacheKey = `rag:submissions:${userId}:${leetcodeUsername || 'none'}:${codeforcesUsername || 'none'}`;
    const cached = analyticsCache.get(cacheKey);
    if (cached) return cached;

    const results = { leetcode: [], codeforces: [] };
    const tasks = [];

    if (leetcodeUsername) {
      tasks.push(
        axios.post(
          'https://leetcode.com/graphql',
          {
            query: `
              query recentSubmissions($username: String!, $limit: Int!) {
                recentSubmissionList(username: $username, limit: $limit) {
                  title
                  titleSlug
                  timestamp
                  statusDisplay
                  lang
                }
              }
            `,
            variables: { username: leetcodeUsername, limit: 15 },
          },
          {
            headers: {
              'Content-Type': 'application/json',
              Referer: 'https://leetcode.com',
              Origin: 'https://leetcode.com',
            },
            timeout: 2500,
          }
        )
          .then((res) => {
            const list = res.data?.data?.recentSubmissionList;
            if (Array.isArray(list)) {
              results.leetcode = list.slice(0, 12).map((s) => ({
                platform: 'LeetCode',
                title: s.title,
                status: s.statusDisplay,
                lang: s.lang || 'unknown',
                date: s.timestamp
                  ? new Date(Number(s.timestamp) * 1000).toISOString().split('T')[0]
                  : 'Recent',
              }));
            }
          })
          .catch(() => {})
      );
    }

    if (codeforcesUsername) {
      tasks.push(
        axios.get(
          `https://codeforces.com/api/user.status?handle=${encodeURIComponent(codeforcesUsername)}&from=1&count=15`,
          { timeout: 2500 }
        )
          .then((res) => {
            const list = res.data?.result;
            if (Array.isArray(list)) {
              results.codeforces = list.slice(0, 12).map((s) => ({
                platform: 'Codeforces',
                title: `${s.problem?.contestId || ''}${s.problem?.index || ''} - ${s.problem?.name || 'Problem'}`,
                rating: s.problem?.rating || null,
                tags: Array.isArray(s.problem?.tags) ? s.problem.tags.slice(0, 3) : [],
                status: s.verdict || 'UNKNOWN',
                lang: s.programmingLanguage || 'unknown',
                date: s.creationTimeSeconds
                  ? new Date(s.creationTimeSeconds * 1000).toISOString().split('T')[0]
                  : 'Recent',
              }));
            }
          })
          .catch(() => {})
      );
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }

    analyticsCache.set(cacheKey, results, 600);
    return results;
  }

  /**
   * Fetches full multi-platform user knowledge from database + cached recent submissions.
   */
  async getUserKnowledgeBase(userId) {
    const [
      user,
      leetcode,
      codeforces,
      github,
      masteries,
      contests,
      dailyStats,
      goals,
      dashboard,
      problemHistory,
    ] = await Promise.all([
      prisma.public_users.findUnique({ where: { id: userId } }),
      prisma.leetcode_profiles.findUnique({ where: { user_id: userId } }),
      prisma.codeforces_profiles.findUnique({ where: { user_id: userId } }),
      prisma.github_profiles.findUnique({ where: { user_id: userId } }),
      prisma.topic_mastery.findMany({ where: { user_id: userId }, orderBy: { solved: 'desc' } }),
      prisma.contest_history.findMany({
        where: { user_id: userId },
        include: { contests: true },
        orderBy: { date: 'desc' },
        take: 10,
      }),
      prisma.daily_stats.findMany({
        where: { user_id: userId },
        orderBy: { date: 'desc' },
        take: 14,
      }),
      prisma.goals.findMany({ where: { user_id: userId } }),
      prisma.dashboard_summary.findUnique({ where: { user_id: userId } }),
      prisma.user_problem_history.findMany({
        where: { user_id: userId },
        include: { problems: true },
        orderBy: { solved_at: 'desc' },
        take: 20,
      }).catch(() => []),
    ]);

    // Fetch GitHub repositories and recent commit history if GitHub profile exists
    let repositories = [];
    let commitHistory = [];
    if (github?.id) {
      const [repoRows, commitRows] = await Promise.all([
        prisma.repositories.findMany({
          where: { github_profile_id: github.id },
          take: 15,
          orderBy: { stars: 'desc' },
        }).catch(() => []),
        prisma.commit_history.findMany({
          where: { github_profile_id: github.id },
          orderBy: { commit_date: 'desc' },
          take: 14,
        }).catch(() => []),
      ]);
      repositories = repoRows || [];
      commitHistory = commitRows || [];
    }

    // Fetch recent live submissions (cached 10m, non-blocking fallback)
    const recentSubmissions = await this._fetchRecentPlatformSubmissions(
      userId,
      leetcode?.username,
      codeforces?.username
    );

    return {
      user: user || {},
      leetcode: leetcode || null,
      codeforces: codeforces || null,
      github: github || null,
      repositories,
      commitHistory,
      masteries: masteries || [],
      contests: contests || [],
      dailyStats: dailyStats || [],
      goals: goals || [],
      dashboard: dashboard || {},
      problemHistory: problemHistory || [],
      recentSubmissions,
    };
  }

  /**
   * Retrieves query-relevant chunks and synthesizes a high-density grounded RAG document.
   */
  buildRagPromptContext(knowledge = {}, userQuery = '') {
    const {
      user = {},
      leetcode = null,
      codeforces = null,
      github = null,
      repositories = [],
      commitHistory = [],
      masteries = [],
      contests = [],
      dailyStats = [],
      goals = [],
      dashboard = {},
      problemHistory = [],
      recentSubmissions = { leetcode: [], codeforces: [] },
    } = knowledge;

    const query = String(userQuery || '').toLowerCase();

    // 1. Core Profile Stats
    const lcSolved = leetcode?.problems_solved || 0;
    const cfSolved = codeforces?.problems_solved || 0;
    const totalSolved = lcSolved + cfSolved;
    const streak = dashboard?.streak || leetcode?.streak || 0;

    // 2. Connected Platforms
    const platforms = [];
    if (leetcode) platforms.push(`LeetCode (@${leetcode.username})`);
    if (codeforces) platforms.push(`Codeforces (@${codeforces.username})`);
    if (github) platforms.push(`GitHub (@${github.username})`);
    const platformListStr = platforms.length > 0 ? platforms.join(', ') : 'None connected yet';

    // 3. Topic Mastery Analytics (distinguish unmeasured accuracy=0 from low measured accuracy)
    const normalizedTopics = masteries.map(m => ({
      topic: m.topic,
      solved: Number(m.solved ?? m.problems_solved ?? 0),
      accuracy: Number(m.accuracy ?? 0),
      masteryScore: Number(m.mastery_score ?? 0),
    }));

    const strongTopics = [...normalizedTopics]
      .filter(t => t.solved >= 15 && (t.accuracy >= 60 || (t.accuracy === 0 && t.solved >= 40)))
      .sort((a, b) => b.solved - a.solved)
      .slice(0, 6);

    const coreKeywords = [
      'dynamic programming', 'dp', 'tree', 'graph', 'segment tree',
      'geometry', 'trie', 'bit', 'backtracking', 'number theory', 'greedy', 'binary search',
    ];
    const weakTopics = [...normalizedTopics]
      .filter(t =>
        (t.solved > 0 && t.accuracy > 0 && t.accuracy < 65)
        || (t.solved <= 35 && coreKeywords.some(k => t.topic.toLowerCase().includes(k)))
      )
      .sort((a, b) => {
        const aAcc = a.accuracy > 0 ? a.accuracy : 50;
        const bAcc = b.accuracy > 0 ? b.accuracy : 50;
        return aAcc - bAcc || a.solved - b.solved;
      })
      .slice(0, 6);

    const formatTopicStat = (t) => {
      const accPart = t.accuracy > 0 ? `, ${t.accuracy}% acc` : ', CF tag count';
      return `${t.topic} (${t.solved} solved${accPart})`;
    };

    // Query-matched topics (RAG keyword retrieval across all 60+ topics)
    const queryTokens = query
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 2 && !['my', 'the', 'and', 'for', 'how', 'why', 'what', 'with', 'tell', 'analyze', 'analyse'].includes(w));

    const matchedTopics = queryTokens.length > 0
      ? normalizedTopics.filter(t => {
          const tl = t.topic.toLowerCase();
          return queryTokens.some(tok => tl.includes(tok) || (tok === 'dp' && tl.includes('dynamic programming')));
        }).slice(0, 6)
      : [];

    // 4. Contest History Formatting
    const formattedContests = contests.map(c => {
      const name = c.contests?.name || 'Contest';
      const platform = c.contests?.platform || (name.toLowerCase().includes('codeforces') ? 'codeforces' : 'leetcode');
      const dateStr = c.date ? new Date(c.date).toISOString().split('T')[0] : 'Recent';
      const rank = c.rank || 'N/A';
      const oldR = c.old_rating || 0;
      const newR = c.new_rating || 0;
      const delta = newR - oldR;
      const sign = delta >= 0 ? `+${delta}` : `${delta}`;
      return `- [${platform.toUpperCase()}] ${name} (${dateStr}): Rank ${rank}, Solved ${c.solved ?? 'N/A'}, Rating: ${oldR} → ${newR} (${sign})`;
    });

    // 5. GitHub Repositories & Commits Formatting
    const formattedRepos = repositories.map(r => {
      const lang = r.language ? ` [${r.language}]` : '';
      const stars = r.stars ? ` (${r.stars}★)` : '';
      const commits = r.commits ? `, ${r.commits} commits` : '';
      return `- ${r.repo_name}${lang}${stars}${commits}`;
    });

    const recentCommitTotal = commitHistory.reduce((sum, c) => sum + (c.commit_count || 0), 0);

    // 6. Recent Past Submissions (DB problemHistory + live cached LC/CF submissions)
    const dbSubmissionLines = problemHistory.slice(0, 10).map(h => {
      const title = h.problems?.title || 'Problem';
      const platform = (h.problems?.platform || 'LC').toUpperCase();
      const diff = h.problems?.difficulty ? ` [${h.problems.difficulty}]` : '';
      const date = h.solved_at ? new Date(h.solved_at).toISOString().split('T')[0] : 'Recent';
      return `- [${platform}] ${title}${diff} (${h.status}, ${h.attempts || 1} attempts, ${date})`;
    });

    const liveSubmissionLines = [
      ...(recentSubmissions.leetcode || []).slice(0, 6).map(
        s => `- [LEETCODE] ${s.title} -> ${s.status} (${s.lang}, ${s.date})`
      ),
      ...(recentSubmissions.codeforces || []).slice(0, 6).map(
        s => `- [CODEFORCES] ${s.title}${s.rating ? ` [Diff ${s.rating}]` : ''}${s.tags?.length ? ` {${s.tags.join(', ')}}` : ''} -> ${s.status} (${s.lang}, ${s.date})`
      ),
    ];

    const allSubmissionLines = [...liveSubmissionLines, ...dbSubmissionLines].slice(0, 12);

    // 7. Recent 14-day Activity & Goals
    const recent14Solved = dailyStats.reduce((sum, d) => sum + (d.problems_solved || 0), 0);
    const recent14Commits = dailyStats.reduce((sum, d) => sum + (d.commits || 0), 0);
    const activeGoalsStr = goals
      .filter(g => !g.completed)
      .slice(0, 4)
      .map(g => `${g.goal} (${g.progress}/${g.target})`)
      .join('; ');

    // 8. Platform Rating Disparity Analysis
    let ratingDisparityNote = '';
    if (leetcode?.contest_rating && codeforces?.contest_rating) {
      const lcRating = leetcode.contest_rating;
      const cfRating = codeforces.contest_rating;
      if (lcRating >= 1900 && cfRating < 1500) {
        ratingDisparityNote = `Platform Dynamics Note: User has a high LeetCode contest rating (${lcRating} - Guardian tier), while their Codeforces rating is ${cfRating} (Pupil tier). This indicates strong fluency with standard DSA templates, alongside potential friction with Codeforces constructive/math ad-hoc problems, strict wrong-answer time penalties, or contest speed on Div. 2/3 C+ problems.`;
      }
    }

    // 9. Query-Specific RAG Retrieval Focus Slice
    let querySpecificFocus = '';
    if (query.includes('dp') || query.includes('dynamic programming')) {
      const dpEntries = normalizedTopics.filter(t => t.topic.toLowerCase().includes('dp') || t.topic.toLowerCase().includes('dynamic'));
      const dpSolved = dpEntries.reduce((sum, t) => sum + t.solved, 0);
      const lcDp = dpEntries.find(t => t.topic.toLowerCase().includes('dynamic programming'));
      const cfDp = dpEntries.find(t => t.topic.toLowerCase() === 'dp');
      const dpSubmissions = allSubmissionLines.filter(l => l.toLowerCase().includes('dp') || l.toLowerCase().includes('dynamic'));
      querySpecificFocus = `
### QUERY RETRIEVAL SLICE: DYNAMIC PROGRAMMING
- Total DP Solved: ${dpSolved} (${lcDp ? `LeetCode: ${lcDp.solved} @ ${lcDp.accuracy}% acc` : ''}${cfDp ? `, Codeforces tag 'dp': ${cfDp.solved} solved` : ''})
- Supporting Topics: Backtracking (${normalizedTopics.find(t => t.topic.toLowerCase().includes('backtracking'))?.solved || 0} solved), Greedy (${normalizedTopics.find(t => t.topic.toLowerCase() === 'greedy')?.solved || 0} solved)
${dpSubmissions.length > 0 ? `- Recent DP Submissions:\n${dpSubmissions.join('\n')}` : ''}`;
    } else if (query.includes('contest') || query.includes('rating') || query.includes('rank') || query.includes('codeforces')) {
      querySpecificFocus = `
### QUERY RETRIEVAL SLICE: CONTEST PERFORMANCE & SPEED
- LeetCode Rating: ${leetcode?.contest_rating || 'N/A'} | Codeforces Rating: ${codeforces?.contest_rating || 'N/A'} (Peak: ${codeforces?.max_rating || 'N/A'})
- Top 5 Retrieved Contest Records:
${formattedContests.slice(0, 5).join('\n') || '- None recorded'}`;
    } else if (query.includes('github') || query.includes('project') || query.includes('repo') || query.includes('commit')) {
      querySpecificFocus = `
### QUERY RETRIEVAL SLICE: GITHUB & PROJECTS
- GitHub Handle: @${github?.username || 'Not connected'}
- Total Commits: ${github?.total_commits || 0} | Streak: ${github?.contribution_streak || 0} days | Recent DB Commit Events: ${recentCommitTotal}
- All Synced Repositories (${repositories.length}/${github?.public_repos || repositories.length || 0}):
${formattedRepos.join('\n') || '- None synced yet'}`;
    } else if (matchedTopics.length > 0) {
      querySpecificFocus = `
### QUERY RETRIEVAL SLICE: MATCHED TOPICS
- Relevant Topic Metrics: ${matchedTopics.map(formatTopicStat).join('; ')}`;
    }

    const lcAcceptance = leetcode?.acceptance_rate
      ? `${Number(leetcode.acceptance_rate).toFixed(1)}% (${leetcode.ac_submissions || lcSolved}/${leetcode.total_submissions || lcSolved} submissions)`
      : 'N/A';

    // Assembly of Complete Grounded Knowledge Base
    return `
================ VERIFIED USER KNOWLEDGE BASE (GROUND TRUTH) ================
User: ${user.username || 'Coder'} (${user.email || 'N/A'})
Connected Platforms: ${platformListStr}
Active Streak: ${streak} days | Total Verified Solved: ${totalSolved} problems
Recent 14-Day Telemetry: ${recent14Solved} problems solved, ${recent14Commits} commits recorded
${activeGoalsStr ? `Active Goals: ${activeGoalsStr}` : ''}

[1] LEETCODE PROFILE:
- Handle: ${leetcode ? `@${leetcode.username}` : 'Not connected'}
- Total Solved: ${lcSolved} (Easy: ${leetcode?.easy || 0}, Medium: ${leetcode?.medium || 0}, Hard: ${leetcode?.hard || 0})
- Acceptance Rate: ${lcAcceptance}
- Global Ranking: ${leetcode?.ranking ? `#${leetcode.ranking.toLocaleString()}` : 'N/A'}
- Contest Rating: ${leetcode?.contest_rating || 'N/A'}

[2] CODEFORCES PROFILE:
- Handle: ${codeforces ? `@${codeforces.username}` : 'Not connected'}
- Current Rating: ${codeforces?.contest_rating || 'N/A'} (Peak Rating: ${codeforces?.max_rating || 'N/A'})
- Total Solved: ${cfSolved} problems

[3] GITHUB PROFILE (IF CONNECTED):
- Handle: ${github ? `@${github.username}` : 'Not connected'}
- Public Repos: ${github?.public_repos || repositories.length || 0} | Followers: ${github?.followers || 0} | Total Stars: ${github?.total_stars || 0}
- Total Commits: ${github?.total_commits || 0} | Contribution Streak: ${github?.contribution_streak || 0} days
- Repositories:
${formattedRepos.slice(0, 8).join('\n') || '- Not connected / no repos synced'}

[4] TOPIC MASTERY BREAKDOWN:
- Top Strengths: ${strongTopics.map(formatTopicStat).join('; ') || 'No topic telemetry yet'}
- Target Growth / Lower-Volume Topics: ${weakTopics.map(formatTopicStat).join('; ') || 'No weak topics flagged yet'}

[5] RECENT CONTEST HISTORY:
${formattedContests.length > 0 ? formattedContests.join('\n') : '- No recorded contests yet.'}

[6] RECENT SUBMISSIONS & PROBLEM HISTORY:
${allSubmissionLines.length > 0 ? allSubmissionLines.join('\n') : '- No recent submission logs cached yet.'}
${ratingDisparityNote ? `\n[7] CROSS-PLATFORM INSIGHTS:\n${ratingDisparityNote}` : ''}
${querySpecificFocus}
=============================================================================`.trim();
  }
}

module.exports = new RagKnowledgeService();
