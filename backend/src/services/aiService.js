const prisma = require('../config/prisma');
const aiProvider = require('./aiProvider');
const recommendationService = require('./recommendationService');
const ragKnowledgeService = require('./ragKnowledgeService');

/**
 * Weekly Reports
 */
const generateWeeklyReport = async (userId) => {
  // 1. Gather stats for user
  const solvedCount = await prisma.user_problem_history.count({
    where: { user_id: userId, status: 'solved' },
  });

  const masteries = await prisma.topic_mastery.findMany({
    where: { user_id: userId },
    orderBy: { mastery_score: 'desc' },
  });

  const strengths = masteries.slice(0, 2).map(m => m.topic);
  const weaknesses = masteries.slice(-2).map(m => m.topic);

  // 2. Fetch AI provider insights
  const reportContent = await aiProvider.generateWeeklyReport({
    problemsSolvedCount: solvedCount,
    strengths: strengths.length > 0 ? strengths : undefined,
    weaknesses: weaknesses.length > 0 ? weaknesses : undefined,
  });

  // 3. Store report in PostgreSQL DB
  return prisma.ai_reports.create({
    data: {
      user_id: userId,
      report: reportContent,
    },
  });
};

const getWeeklyReports = async (userId) => {
  return prisma.ai_reports.findMany({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
  });
};

/**
 * Recommendations
 */
const generateRecommendations = async (userId) => {
  const result = await recommendationService.getPersonalizedRecommendations(userId, { topK: 5 });
  return result.recommendations;
};

const getRecommendations = async (userId) => {
  // Check if user has personalized recommendations
  const result = await recommendationService.getPersonalizedRecommendations(userId, { topK: 5 });
  return result.recommendations;
};

/**
 * Learning Roadmap & Steps
 */
const generateLearningRoadmap = async (userId, topic) => {
  // 1. Call AI provider to generate steps
  const roadmapData = await aiProvider.generateRoadmap(topic);

  // 2. Write roadmap and step mappings inside PostgreSQL
  return prisma.$transaction(async (tx) => {
    const roadmap = await tx.roadmaps.create({
      data: {
        user_id: userId,
        title: roadmapData.title,
        description: roadmapData.description,
      },
    });

    const steps = [];
    for (const step of roadmapData.steps) {
      const stepRecord = await tx.roadmap_steps.create({
        data: {
          roadmap_id: roadmap.id,
          title: step.title,
          description: step.description,
          step_order: step.stepOrder,
        },
      });
      steps.push(stepRecord);
    }

    return {
      ...roadmap,
      steps,
    };
  });
};

const getLearningRoadmaps = async (userId) => {
  return prisma.roadmaps.findMany({
    where: { user_id: userId },
    include: { roadmap_steps: true },
    orderBy: { created_at: 'desc' },
  });
};

const updateRoadmapStep = async (userId, stepId, completed) => {
  // Verify step owner through roadmap relation
  const step = await prisma.roadmap_steps.findFirst({
    where: {
      id: stepId,
      roadmaps: { user_id: userId },
    },
  });

  if (!step) {
    const error = new Error('Roadmap step not found');
    error.statusCode = 404;
    throw error;
  }

  // Update step status
  const updatedStep = await prisma.roadmap_steps.update({
    where: { id: stepId },
    data: { completed },
  });

  // Re-calculate roadmap overall completion progress
  const allSteps = await prisma.roadmap_steps.findMany({
    where: { roadmap_id: step.roadmap_id },
  });

  const completedCount = allSteps.filter(s => s.completed).length;
  const progressPercentage = parseFloat(((completedCount / allSteps.length) * 100).toFixed(2));

  await prisma.roadmaps.update({
    where: { id: step.roadmap_id },
    data: { progress: progressPercentage },
  });

  return updatedStep;
};

/**
 * Chat History & Conversations
 */
const sendMessage = async (userId, conversationId, messageContent) => {
  let activeConversationId = conversationId;

  // 1. Create a new conversation if not specified
  if (!activeConversationId) {
    const conv = await prisma.conversations.create({
      data: {},
    });
    // Create participant entry
    await prisma.conversation_participants.create({
      data: {
        conversation_id: conv.id,
        user_id: userId,
      },
    });
    activeConversationId = conv.id;
  }

  // 2. Fetch most recent message history for multi-turn context (ordered chronologically)
  const recentMessagesDesc = await prisma.messages.findMany({
    where: { conversation_id: activeConversationId },
    orderBy: { sent_at: 'desc' },
    take: 16,
  });
  const previousMessages = [...recentMessagesDesc].reverse();

  // Role attribution: Assistant messages are stored with is_read: true; User messages with is_read: false
  const contextStr = previousMessages
    .map(m => `${m.is_read ? 'Assistant' : 'User'}: ${m.message}`)
    .join('\n');

  // 3. Save User message record (is_read: false indicates User)
  const userMsg = await prisma.messages.create({
    data: {
      conversation_id: activeConversationId,
      sender_id: userId,
      message: messageContent,
      is_read: false,
    },
  });

  // 3.5 Fetch full grounded RAG knowledge base for user
  const userKnowledge = await ragKnowledgeService.getUserKnowledgeBase(userId);
  const ragContext = ragKnowledgeService.buildRagPromptContext(userKnowledge, messageContent);

  // 4. Generate grounded chatbot response from AI provider using RAG knowledge base
  const responseStr = await aiProvider.generateChatMessage(contextStr, messageContent, userKnowledge, ragContext);

  // 5. Save System / Assistant message response (is_read: true indicates Assistant)
  const systemMsg = await prisma.messages.create({
    data: {
      conversation_id: activeConversationId,
      sender_id: userId,
      message: responseStr,
      is_read: true,
    },
  });

  // 6. Touch conversation updated_at so latest active chat rises to top
  await prisma.conversations.update({
    where: { id: activeConversationId },
    data: { updated_at: new Date() },
  }).catch(() => {});

  return {
    conversationId: activeConversationId,
    userMessage: userMsg,
    systemMessage: systemMsg,
  };
};

const getConversations = async (userId) => {
  const participations = await prisma.conversation_participants.findMany({
    where: { user_id: userId },
  });
  const convIds = participations.map(p => p.conversation_id).filter(Boolean);
  if (convIds.length === 0) return [];

  const convs = await prisma.conversations.findMany({
    where: { id: { in: convIds } },
    include: { messages: true },
    orderBy: { updated_at: 'desc' },
  });

  // Sort embedded messages newest-first and order conversations by latest activity
  return convs
    .map(c => {
      const msgs = Array.isArray(c.messages)
        ? [...c.messages].sort((a, b) => new Date(b.sent_at || 0) - new Date(a.sent_at || 0))
        : [];
      const firstUserMsg = [...msgs].reverse().find(m => !m.is_read) || msgs[0];
      return {
        ...c,
        title: firstUserMsg ? firstUserMsg.message.slice(0, 60) : 'New Coaching Session',
        lastMessageAt: msgs[0]?.sent_at || c.updated_at || c.created_at,
        messages: msgs.slice(0, 1),
      };
    })
    .sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
};

const getConversationHistory = async (userId, conversationId) => {
  // Verify participant permissions
  const participant = await prisma.conversation_participants.findUnique({
    where: {
      conversation_id_user_id: {
        conversation_id: conversationId,
        user_id: userId,
      },
    },
  });

  if (!participant) {
    const error = new Error('Conversation not found');
    error.statusCode = 404;
    throw error;
  }

  return prisma.messages.findMany({
    where: { conversation_id: conversationId },
    orderBy: { sent_at: 'asc' },
  });
};

/**
 * AI Summary APIs
 */
const getAISummary = async (userId) => {
  // Fetch summary inputs (Analytics Service layer)
  const [leetcode, github, codeforces, dashboard, masteries] = await Promise.all([
    prisma.leetcode_profiles.findUnique({ where: { user_id: userId } }),
    prisma.github_profiles.findUnique({ where: { user_id: userId } }),
    prisma.codeforces_profiles.findUnique({ where: { user_id: userId } }),
    prisma.dashboard_summary.findUnique({ where: { user_id: userId } }),
    prisma.topic_mastery.findMany({ where: { user_id: userId }, orderBy: { mastery_score: 'desc' }, take: 3 })
  ]);

  const totalSolved = (leetcode?.problems_solved || 0) + (codeforces?.problems_solved || 0);
  const streak = dashboard?.streak || 0;
  
  // Format User Analytics JSON
  const analyticsJSON = {
    platforms: {
      leetcode: { solved: leetcode?.problems_solved || 0, ranking: leetcode?.ranking },
      github: { score: dashboard?.github_score || 0, commits: github?.total_commits || 0 },
      codeforces: { rating: codeforces?.contest_rating || 0, maxRating: codeforces?.max_rating || 0 }
    },
    activity: {
      totalSolved,
      currentStreak: streak,
      weeklyProgress: dashboard?.weekly_progress || {}
    },
    topStrengths: masteries.map(m => m.topic)
  };

  // Pass JSON to Gemini API
  const summary = await aiProvider.generateSummary(analyticsJSON);

  return { summary }; // Note: Dashboard expects the summary text directly inside data.summary
};

module.exports = {
  generateWeeklyReport,
  getWeeklyReports,
  generateRecommendations,
  getRecommendations,
  generateLearningRoadmap,
  getLearningRoadmaps,
  updateRoadmapStep,
  sendMessage,
  getConversations,
  getConversationHistory,
  getAISummary,
};
