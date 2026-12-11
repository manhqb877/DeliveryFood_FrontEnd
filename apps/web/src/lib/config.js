/**
 * Cấu hình URL backend cho web khách hàng — MỌI request đi qua 1 API Gateway.
 * Deploy: chỉ cần đặt biến môi trường lúc build (Next.js nhúng NEXT_PUBLIC_* vào bundle):
 *   NEXT_PUBLIC_API_URL=https://api.ten-mien.com/api/v1
 *   NEXT_PUBLIC_AI_AGENT_URL=https://api.ten-mien.com      (tuỳ chọn, mặc định = gateway)
 */
const trimSlash = (s) => String(s).replace(/\/+$/, '');

export const API_BASE = trimSlash(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1');
export const GATEWAY_URL = API_BASE.replace(/\/api\/v1$/, '');
export const AI_AGENT_URL = trimSlash(process.env.NEXT_PUBLIC_AI_AGENT_URL || GATEWAY_URL);
export const WS_CHAT_URL = `${GATEWAY_URL}/ws-chat`;
