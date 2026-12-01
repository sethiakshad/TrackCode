import apiClient from '../axios';

/**
 * Get the AI suggestions/recommendations for a user.
 */
export async function getAiRecommendations() {
  const response = await apiClient.get('/ai/recommendations');
  return response.data;
}

/**
 * Get AI chat feedback / performance analysis summary.
 */
export async function getAiFeedbackSummary() {
  const response = await apiClient.get('/ai/summary').catch(() => null);
  // response is already {status, data:{summary:...}} from axios interceptor
  return response?.data?.summary || response?.summary || "You're making great progress! Keep consistency by solving at least 1 medium problem every day.";
}

/**
 * Send a message to the AI coach.
 */
export async function sendChatMessage(message, conversationId = null) {
  const payload = conversationId ? { message, conversationId } : { message };
  const response = await apiClient.post('/ai/chat', payload);
  return response.data;
}

/**
 * Get all conversations for current user.
 */
export async function getConversations() {
  const response = await apiClient.get('/ai/conversations').catch(() => null);
  return response?.data || [];
}

/**
 * Get message history for a specific conversation.
 */
export async function getConversationHistory(conversationId) {
  if (!conversationId) return [];
  const response = await apiClient.get(`/ai/conversation/${conversationId}`).catch(() => null);
  return response?.data || [];
}
