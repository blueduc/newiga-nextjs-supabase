export interface ModelInfo {
  id: string;
  ownedBy?: string;
}

export interface FetchModelsOptions {
  baseUrl: string;
  accessToken: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ResolveChatModelOptions extends FetchModelsOptions {
  preferredId?: string;
}

const MODEL_LIST_TIMEOUT_MS = 10000;

// 网关只返回模型 id，没有能力和延迟元数据，只能按 id 里的规格词排优先级。
// turbo 快且够用，是这个 demo 的默认档；重推理的 pro 排在最后——实测单次打标签要 15s 以上，
// 会把 45s 的对话超时和后台批处理拖垮。想固定用某个模型就设 NEXT_PUBLIC_AI_MODEL。
const MODEL_PREFERENCE = ['turbo', 'lite', 'mini'];

/** 同一个 Supabase 域名的模型列表在页面生命周期内只拉一次。 */
const modelListCache = new Map<string, Promise<ModelInfo[]>>();

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function toModelInfo(item: unknown): ModelInfo | null {
  if (!item || typeof item !== 'object') return null;
  const { id, owned_by: ownedBy } = item as { id?: unknown; owned_by?: unknown };
  if (typeof id !== 'string') return null;
  const normalizedId = id.trim();
  if (!normalizedId) return null;
  return { id: normalizedId, ownedBy: typeof ownedBy === 'string' ? ownedBy : undefined };
}

/** 解析 AI-Gateway `/v1/models` 的响应，兼容 `{object:'list',data:[...]}` 和裸数组两种形态。 */
export function parseModelList(payload: unknown): ModelInfo[] {
  const items = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown }).data)
      ? ((payload as { data: unknown[] }).data)
      : [];

  const models: ModelInfo[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const model = toModelInfo(item);
    if (!model || seen.has(model.id)) continue;
    seen.add(model.id);
    models.push(model);
  }
  return models;
}

function preferenceRank(id: string) {
  const normalized = id.toLowerCase();
  const index = MODEL_PREFERENCE.findIndex((keyword) => normalized.includes(keyword));
  return index === -1 ? MODEL_PREFERENCE.length : index;
}

/**
 * 在网关返回的模型里挑一个用于对话：先用指定模型，否则按 MODEL_PREFERENCE 挑，
 * 同优先级保持网关返回顺序；一个档位都没命中才退回列表第一个。
 */
export function selectChatModel(models: ModelInfo[], preferredId?: string): string {
  if (models.length === 0) {
    throw new Error('AI-Gateway 没有可用模型，请先在 Supabase 控制台开通模型');
  }
  const preferred = (preferredId || '').trim();
  if (preferred && models.some((model) => model.id === preferred)) return preferred;
  return models.reduce((best, model) =>
    preferenceRank(model.id) < preferenceRank(best.id) ? model : best,
  ).id;
}

export async function fetchModels({
  baseUrl,
  accessToken,
  signal,
  timeoutMs = MODEL_LIST_TIMEOUT_MS,
}: FetchModelsOptions): Promise<ModelInfo[]> {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  if (!normalizedBaseUrl) throw new Error('请配置 NEXT_PUBLIC_SUPABASE_URL');
  if (!accessToken) throw new Error('请先登录后再使用 AI 能力');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromExternal = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', abortFromExternal, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(`${normalizedBaseUrl}/v1/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
  } catch {
    throw new Error('获取可用模型列表超时，请稍后重试');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromExternal);
  }

  if (!response.ok) {
    throw new Error(`获取可用模型列表失败：${(await response.text().catch(() => '')) || response.status}`);
  }
  return parseModelList(await response.json());
}

/** 从 AI-Gateway 动态取模型并选定一个，失败和空列表都不会写进缓存。 */
export async function resolveChatModel(options: ResolveChatModelOptions): Promise<string> {
  const cacheKey = normalizeBaseUrl(options.baseUrl);
  let pending = modelListCache.get(cacheKey);
  if (!pending) {
    pending = fetchModels(options);
    modelListCache.set(cacheKey, pending);
    pending.catch(() => modelListCache.delete(cacheKey));
  }

  const models = await pending;
  if (models.length === 0) modelListCache.delete(cacheKey);
  return selectChatModel(models, options.preferredId);
}

export function clearModelCache() {
  modelListCache.clear();
}

export interface ChatRequestOptions {
  temperature?: number;
  stream?: boolean;
}

/**
 * 组装 `/v1/chat/completions` 请求体。
 *
 * 平台上的 doubao-seed-* 全是思考模型，开着深度思考时一次资料打标签实测要 87s
 * （2.1-pro 122s），会顶穿本项目 45s 的调用超时，表现为问答一直卡住、后台处理失败。
 * 这里统一关掉深度思考，实测同样的请求降到 6.6s。需要推理质量时把 thinking 去掉，
 * 并同步放大 CHAT_TIMEOUT_MS / ASK_ROUTE_TIMEOUT_MS 等超时。
 */
export function buildChatRequestBody(
  model: string,
  messages: unknown[],
  { temperature, stream = false }: ChatRequestOptions = {},
) {
  return {
    model,
    messages,
    stream,
    thinking: { type: 'disabled' },
    ...(temperature === undefined ? {} : { temperature }),
  };
}
