const matchingService = require('../services/matchingService');
const prisma = require('../config/prisma');

/**
 * GET /api/v1/matching/profile
 * Returns the current authenticated user's 10D skill vector and player profile.
 */
const getMyPlayerProfile = async (req, res, next) => {
  try {
    const profile = await matchingService.getUserPlayerProfile(req.userId);
    res.json({
      status: 'success',
      data: {
        userId: profile.userId,
        username: profile.username,
        contestRating: profile.contestRating,
        problemsSolved: profile.problemsSolved,
        vectorDimensions: matchingService.VECTOR_DIMENSIONS,
        vector: profile.vector,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/matching/find-match
 * Finds the top 1v1 opponents for the authenticated user using vector similarity.
 */
const findMatch = async (req, res, next) => {
  try {
    const topK = parseInt(req.query.topK, 10) || 5;
    const algorithm = req.query.algorithm || 'optimized'; // 'naive' or 'optimized'

    // 1. Fetch authenticated user profile
    const targetPlayer = await matchingService.getUserPlayerProfile(req.userId);

    // 2. Fetch candidate players from database
    const users = await prisma.public_users.findMany({
      where: { id: { not: req.userId } },
      take: 50,
      include: {
        leetcode_profiles: true,
        codeforces_profiles: true,
        dashboard_summary: true,
      },
    });

    const candidates = users.map(u => {
      const lc = u.leetcode_profiles;
      const cf = u.codeforces_profiles;
      const rating = lc?.contest_rating || cf?.contest_rating || 1200;
      const solved = (lc?.problems_solved || 0) + (cf?.problems_solved || 0);

      const p = {
        userId: u.id,
        username: u.username,
        contestRating: rating,
        problemsSolved: solved,
        easy: lc?.easy || 0,
        medium: lc?.medium || 0,
        hard: lc?.hard || 0,
        accuracy: 85.0,
        topics: {},
      };
      p.vector = matchingService.extractPlayerVector(p);
      p.unitVector = matchingService.toUnitVector(p.vector);
      return p;
    });

    const result = algorithm === 'naive'
      ? matchingService.findMatchNaive(targetPlayer, candidates, topK)
      : matchingService.findMatchOptimized(targetPlayer, candidates, topK);

    res.json({
      status: 'success',
      data: result,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/matching/record-outcome
 * Records the result of a 1v1 match and applies dynamic Elo rating updates.
 */
const recordMatchOutcome = async (req, res, next) => {
  try {
    const { opponentUserId, outcome } = req.body; // outcome: 'win' | 'loss' | 'draw'
    if (!opponentUserId || !['win', 'loss', 'draw'].includes(outcome)) {
      return res.status(400).json({
        status: 'error',
        message: 'opponentUserId and outcome (win/loss/draw) are required',
      });
    }

    const [playerA, playerB] = await Promise.all([
      matchingService.getUserPlayerProfile(req.userId),
      matchingService.getUserPlayerProfile(opponentUserId),
    ]);

    const scoreA = outcome === 'win' ? 1.0 : (outcome === 'draw' ? 0.5 : 0.0);
    const eloResult = matchingService.calculateEloUpdate(
      playerA.contestRating,
      playerB.contestRating,
      scoreA
    );

    // Update player A rating in dashboard_summary
    await prisma.dashboard_summary.update({
      where: { user_id: req.userId },
      data: { contest_rating: eloResult.playerA.newRating },
    });

    res.json({
      status: 'success',
      data: {
        matchId: `match_${Date.now()}`,
        outcome,
        playerA: {
          userId: req.userId,
          username: playerA.username,
          oldRating: eloResult.playerA.oldRating,
          newRating: eloResult.playerA.newRating,
          ratingDelta: eloResult.playerA.delta,
        },
        playerB: {
          userId: opponentUserId,
          username: playerB.username,
          oldRating: eloResult.playerB.oldRating,
          newRating: eloResult.playerB.newRating,
          ratingDelta: eloResult.playerB.delta,
        },
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getMyPlayerProfile,
  findMatch,
  recordMatchOutcome,
};

