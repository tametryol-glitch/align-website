import { createClient } from './supabase';
import { rankFeedPosts, type RankablePost } from './feedRankingEngine';
import { getSeenCounts } from './impressionService';
import { musicColumns, musicFromRow, MAX_POST_IMAGES, type AttachedMusic } from './postMusic';

// ── Types ──────────────────────────────────────────────────────────
export type ReactionEmoji = '✨' | '🔥' | '💜' | '🌙' | '⚡' | '😂' | '😠' | '😢';

export interface PostReaction {
  emoji: ReactionEmoji;
  count: number;
  userReacted: boolean;
}

export interface FeedComment {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  text: string;
  createdAt: string;
  /** null for a top-level comment, the parent's id for a reply. */
  parentCommentId?: string | null;
  replyCount?: number;
  isEdited?: boolean;
  /** A GIF / sticker / photo posted as its own image (the app stores comments this way). */
  imageUrl?: string;
  mediaKind?: string;
}

/** A user tagged in a post (e.g. the two people in a cosmic_match card). */
export interface TaggedUser {
  userId: string;
  userName: string;
  userAvatar?: string;
}

export interface FeedPost {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  type: 'chart_share' | 'reading_share' | 'photo' | 'video' | 'text' | 'transit_alert' | 'compatibility_result' | 'cosmic_match' | 'birthday';
  content: string;
  imageUrl?: string;
  mediaKind?: 'photo' | 'sticker' | 'gif';
  /** Every photo of a multi-photo post, in order (imageUrl = the first). */
  mediaUrls?: string[];
  /** Song from the music library playing under a photo post. */
  music?: AttachedMusic;
  videoUrl?: string;
  posterUrl?: string;
  /** Total video plays (unique-per-user log lives in post_video_views). */
  videoViewsCount?: number;
  /** Unique people (not the author) who saw this post in the feed. */
  viewersCount?: number;
  /**
   * Creator opt-out for video posts. When false no download button is shown.
   * Defaults to true; only meaningful when videoUrl is set.
   */
  allowDownload?: boolean;
  chartData?: any;
  reactions: PostReaction[];
  comments: FeedComment[];
  commentCount: number;
  createdAt: string;
  updatedAt?: string;
  visibility: 'friends' | 'public';
  originalPostId?: string;
  originalUserName?: string;
  style?: { preset?: string; font?: string } | null;
  // Users tagged in this post — the two matched people for 'cosmic_match'.
  taggedUsers?: TaggedUser[];
}

export const REACTION_OPTIONS: { emoji: ReactionEmoji; label: string }[] = [
  { emoji: '✨', label: 'Resonates' },
  { emoji: '🔥', label: 'Fire' },
  { emoji: '💜', label: 'Felt That' },
  { emoji: '🌙', label: 'Deep' },
  { emoji: '⚡', label: 'Mind Blown' },
  { emoji: '😂', label: 'Funny' },
  { emoji: '😠', label: 'Angry' },
  { emoji: '😢', label: 'Sad' },
];

export const POST_STYLE_PRESETS = [
  { id: 'default', label: 'Default', gradient: ['transparent', 'transparent'], textColor: '' },
  { id: 'midnight', label: 'Midnight', gradient: ['#0F1F4D', '#1E3A8A'], textColor: '#FFFFFF' },
  { id: 'aurora', label: 'Aurora', gradient: ['#8B5CF6', '#EC4899'], textColor: '#FFFFFF' },
  { id: 'sunset', label: 'Sunset', gradient: ['#F97316', '#DC2626'], textColor: '#FFFFFF' },
  { id: 'ocean', label: 'Ocean', gradient: ['#0891B2', '#1E3A8A'], textColor: '#FFFFFF' },
  { id: 'forest', label: 'Forest', gradient: ['#047857', '#065F46'], textColor: '#FFFFFF' },
  { id: 'lavender', label: 'Lavender', gradient: ['#E9D5FF', '#DDD6FE'], textColor: '#3B0764' },
  { id: 'noir', label: 'Noir', gradient: ['#000000', '#1A1A1A'], textColor: '#FFFFFF' },
];

// ── Service ────────────────────────────────────────────────────────

/**
 * Record a view on a feed post's video. Mirrors the reels design:
 * one row per (post, user) in post_video_views = unique-viewer log,
 * plus a denormalized total-plays counter on the post. Best effort.
 */
export async function recordPostVideoView(postId: string, userId: string): Promise<void> {
  try {
    if (!userId) return;
    const supabase = createClient();

    await supabase.from('post_video_views').upsert(
      { post_id: postId, user_id: userId, watched_at: new Date().toISOString() },
      { onConflict: 'post_id,user_id' },
    );

    await supabase.rpc('increment_post_video_views', { p_post_id: postId });
  } catch { /* best effort */ }
}

/**
 * Accepted friendships for a user, as a set of the OTHER person's id.
 *
 * Feeds the ranker's social score. Mobile already did this; on web the
 * social term was dead weight because is_friend was never populated, so
 * 17% of the ranking weight was permanently zero.
 *
 * Best effort — an empty set just means no social boost this page.
 */
async function getFriendIdSet(userId: string): Promise<Set<string>> {
  if (!userId) return new Set();
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('friendships')
      .select('user_id, friend_id')
      .eq('status', 'accepted')
      .or(`user_id.eq.${userId},friend_id.eq.${userId}`);

    if (error || !data) return new Set();

    const ids = new Set<string>();
    for (const f of data as Array<{ user_id: string; friend_id: string }>) {
      ids.add(f.user_id === userId ? f.friend_id : f.user_id);
    }
    return ids;
  } catch {
    return new Set();
  }
}

export async function getFeed(userId: string, before?: string): Promise<FeedPost[]> {
  const supabase = createClient();
  const PAGE = 30;

  let query = supabase
    .from('posts')
    .select('*, profile:profiles!posts_user_id_fkey(display_name, avatar_url, sun_sign)')
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .limit(PAGE);

  if (before) query = query.lt('created_at', before);

  const { data: rawPosts, error } = await query;
  // Surface real query/RLS errors instead of silently returning an empty feed.
  if (error) { console.error('[getFeed] query failed:', error.code, error.message, error.details); throw new Error(error.message || 'Feed query failed'); }
  if (!rawPosts?.length) return [];

  const postIds = rawPosts.map((p: any) => p.id);

  // Ranking inputs fetched alongside the page. Both are best-effort: if
  // either fails the feed still renders, just ranked less well.
  const [seenCounts, friendIds] = await Promise.all([
    getSeenCounts(userId, postIds),
    getFriendIdSet(userId),
  ]);

  // Batch-fetch reactions and comments
  const [reactionsRes, commentsRes] = await Promise.all([
    supabase.from('post_reactions').select('post_id, emoji, user_id').in('post_id', postIds),
    supabase.from('post_comments').select('id, post_id, user_id, text, created_at, parent_comment_id, image_url, media_kind').in('post_id', postIds).eq('is_deleted', false).order('created_at', { ascending: true }),
  ]);

  const reactionsMap = new Map<string, PostReaction[]>();
  for (const r of reactionsRes.data || []) {
    if (!reactionsMap.has(r.post_id)) reactionsMap.set(r.post_id, []);
    const arr = reactionsMap.get(r.post_id)!;
    const existing = arr.find((x) => x.emoji === r.emoji);
    if (existing) {
      existing.count++;
      if (r.user_id === userId) existing.userReacted = true;
    } else {
      arr.push({ emoji: r.emoji, count: 1, userReacted: r.user_id === userId });
    }
  }

  // Batch-fetch commenter profiles
  const commentUserIds = Array.from(new Set((commentsRes.data || []).map((c: any) => c.user_id)));
  const commentProfileMap: Record<string, any> = {};
  if (commentUserIds.length > 0) {
    const { data: cProfiles } = await supabase.from('profiles').select('id, display_name, avatar_url').in('id', commentUserIds);
    if (cProfiles) cProfiles.forEach((p: any) => { commentProfileMap[p.id] = p; });
  }

  // Batch-fetch tagged users for cosmic_match posts.
  const taggedMap = new Map<string, TaggedUser[]>();
  const taggablePostIds = rawPosts.filter((p: any) => p.type === 'cosmic_match').map((p: any) => p.id);
  if (taggablePostIds.length > 0) {
    const { data: tagRows } = await supabase
      .from('post_tagged_users')
      .select('post_id, tagged_user_id, profile:profiles!post_tagged_users_tagged_user_id_fkey(display_name, avatar_url)')
      .in('post_id', taggablePostIds);
    for (const t of tagRows || []) {
      if (!taggedMap.has(t.post_id)) taggedMap.set(t.post_id, []);
      taggedMap.get(t.post_id)!.push({
        userId: t.tagged_user_id,
        userName: (t as any).profile?.display_name || 'User',
        userAvatar: (t as any).profile?.avatar_url || undefined,
      });
    }
  }

  const commentsMap = new Map<string, FeedComment[]>();
  const commentCountMap = new Map<string, number>();
  for (const c of commentsRes.data || []) {
    const profile = commentProfileMap[c.user_id];
    const comment: FeedComment = {
      id: c.id,
      userId: c.user_id,
      userName: profile?.display_name || 'User',
      userAvatar: profile?.avatar_url || undefined,
      text: c.text,
      createdAt: c.created_at,
      parentCommentId: c.parent_comment_id || null,
      imageUrl: c.image_url || undefined,
      mediaKind: c.media_kind || undefined,
    };
    // Replies live under their parent in the sheet — the card preview
    // only shows top-level comments, but the count covers the thread.
    if (!c.parent_comment_id) {
      if (!commentsMap.has(c.post_id)) commentsMap.set(c.post_id, []);
      commentsMap.get(c.post_id)!.push(comment);
    }
    commentCountMap.set(c.post_id, (commentCountMap.get(c.post_id) || 0) + 1);
  }

  const feedPosts = rawPosts.map((p: any) => {
    const profile = p.profile as any;
    const comments = commentsMap.get(p.id) || [];
    return {
      id: p.id,
      userId: p.user_id,
      userName: profile?.display_name || 'User',
      userAvatar: profile?.avatar_url || undefined,
      type: p.type,
      content: p.content || '',
      imageUrl: p.image_url || undefined,
      mediaKind: p.media_kind || undefined,
      mediaUrls: Array.isArray(p.media_urls) && p.media_urls.length ? p.media_urls : undefined,
      music: musicFromRow(p),
      videoUrl: p.video_url || undefined,
      posterUrl: p.poster_url || undefined,
      videoViewsCount: p.video_views_count || 0,
      viewersCount: p.viewers_count || 0,
      // Rows predating the downloads migration have no value — treat those
      // as allowed, matching the DB default.
      allowDownload: p.allow_download !== false,
      chartData: p.chart_data || undefined,
      reactions: reactionsMap.get(p.id) || [],
      comments: comments.slice(0, 3),
      commentCount: commentCountMap.get(p.id) || 0,
      createdAt: p.created_at,
      updatedAt: p.updated_at || undefined,
      visibility: p.visibility || 'public',
      originalPostId: p.original_post_id || undefined,
      originalUserName: p.original_user_name || undefined,
      style: p.style || null,
      taggedUsers: taggedMap.get(p.id) || undefined,
    } as FeedPost;
  });

  // Algorithmic ranking (flip ALGORITHMIC_FEED_ENABLED to true to activate)
  const ALGORITHMIC_FEED_ENABLED = true;
  if (ALGORITHMIC_FEED_ENABLED) {
    // likes_count stays 0 by design: reactions replaced the legacy like
    // model on this surface, and reposts are not counted on posts rows.
    const impressionsById = new Map<string, number>(
      rawPosts.map((p: any) => [p.id, p.impressions_count || 0]),
    );
    const rankable: RankablePost[] = feedPosts.map((fp) => ({
      id: fp.id,
      user_id: fp.userId,
      created_at: fp.createdAt,
      likes_count: 0,
      comments_count: fp.commentCount,
      reactions_count: fp.reactions.reduce((sum: number, r: PostReaction) => sum + r.count, 0),
      reposts_count: 0,
      visibility: fp.visibility,
      is_friend: friendIds.has(fp.userId),
      seen_count: seenCounts[fp.id] || 0,
      impressions_count: impressionsById.get(fp.id) || 0,
    }));
    const ranked = rankFeedPosts(rankable, userId);
    const rankById = new Map(ranked.map((r, i) => [r.id, i]));
    return feedPosts.sort(
      (a, b) => (rankById.get(a.id) ?? 0) - (rankById.get(b.id) ?? 0),
    );
  }

  return feedPosts;
}

export async function getUserPosts(targetUserId: string, currentUserId: string): Promise<FeedPost[]> {
  const supabase = createClient();

  const { data: rawPosts, error } = await supabase
    .from('posts')
    .select('*, profile:profiles!posts_user_id_fkey(display_name, avatar_url, sun_sign)')
    .eq('user_id', targetUserId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error || !rawPosts?.length) return [];

  const postIds = rawPosts.map((p: any) => p.id);

  const [reactionsRes, commentsRes] = await Promise.all([
    supabase.from('post_reactions').select('post_id, emoji, user_id').in('post_id', postIds),
    supabase.from('post_comments').select('id, post_id, user_id, text, created_at, parent_comment_id, image_url, media_kind').in('post_id', postIds).eq('is_deleted', false).order('created_at', { ascending: true }),
  ]);

  const reactionsMap = new Map<string, PostReaction[]>();
  for (const r of reactionsRes.data || []) {
    if (!reactionsMap.has(r.post_id)) reactionsMap.set(r.post_id, []);
    const arr = reactionsMap.get(r.post_id)!;
    const existing = arr.find((x) => x.emoji === r.emoji);
    if (existing) {
      existing.count++;
      if (r.user_id === currentUserId) existing.userReacted = true;
    } else {
      arr.push({ emoji: r.emoji, count: 1, userReacted: r.user_id === currentUserId });
    }
  }

  const commentUserIds2 = Array.from(new Set((commentsRes.data || []).map((c: any) => c.user_id)));
  const commentProfileMap2: Record<string, any> = {};
  if (commentUserIds2.length > 0) {
    const { data: cProfiles } = await supabase.from('profiles').select('id, display_name, avatar_url').in('id', commentUserIds2);
    if (cProfiles) cProfiles.forEach((p: any) => { commentProfileMap2[p.id] = p; });
  }

  const commentsMap = new Map<string, FeedComment[]>();
  const commentCountMap = new Map<string, number>();
  for (const c of commentsRes.data || []) {
    const profile = commentProfileMap2[c.user_id];
    const comment: FeedComment = {
      id: c.id,
      userId: c.user_id,
      userName: profile?.display_name || 'User',
      userAvatar: profile?.avatar_url || undefined,
      text: c.text,
      createdAt: c.created_at,
      parentCommentId: c.parent_comment_id || null,
      imageUrl: c.image_url || undefined,
      mediaKind: c.media_kind || undefined,
    };
    if (!c.parent_comment_id) {
      if (!commentsMap.has(c.post_id)) commentsMap.set(c.post_id, []);
      commentsMap.get(c.post_id)!.push(comment);
    }
    commentCountMap.set(c.post_id, (commentCountMap.get(c.post_id) || 0) + 1);
  }

  return rawPosts.map((p: any) => {
    const profile = p.profile as any;
    const comments = commentsMap.get(p.id) || [];
    return {
      id: p.id,
      userId: p.user_id,
      userName: profile?.display_name || 'User',
      userAvatar: profile?.avatar_url || undefined,
      type: p.type,
      content: p.content || '',
      imageUrl: p.image_url || undefined,
      mediaKind: p.media_kind || undefined,
      mediaUrls: Array.isArray(p.media_urls) && p.media_urls.length ? p.media_urls : undefined,
      music: musicFromRow(p),
      videoUrl: p.video_url || undefined,
      posterUrl: p.poster_url || undefined,
      videoViewsCount: p.video_views_count || 0,
      viewersCount: p.viewers_count || 0,
      // Rows predating the downloads migration have no value — treat those
      // as allowed, matching the DB default.
      allowDownload: p.allow_download !== false,
      chartData: p.chart_data || undefined,
      reactions: reactionsMap.get(p.id) || [],
      comments: comments.slice(0, 3),
      commentCount: commentCountMap.get(p.id) || 0,
      createdAt: p.created_at,
      updatedAt: p.updated_at || undefined,
      visibility: p.visibility || 'public',
      originalPostId: p.original_post_id || undefined,
      originalUserName: p.original_user_name || undefined,
      style: p.style || null,
    } as FeedPost;
  });
}

export async function uploadPostMedia(userId: string, file: File): Promise<string> {
  const { validateUpload } = await import('./sanitize');
  const category = file.type.startsWith('video/') ? 'video' as const : 'image' as const;
  const err = validateUpload(file, category);
  if (err) throw new Error(err);

  const supabase = createClient();
  const ext = file.name.split('.').pop() || 'jpg';
  // Random suffix: multi-photo posts upload in parallel, and two files in the
  // same millisecond would otherwise collide ("The resource already exists").
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('post-media')
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) throw new Error(uploadError.message);

  const { data: urlData } = supabase.storage.from('post-media').getPublicUrl(path);
  return urlData.publicUrl;
}

export async function createPost(post: {
  userId: string;
  type: FeedPost['type'];
  content: string;
  visibility: 'friends' | 'public';
  imageUrl?: string;
  mediaKind?: string;
  /** All photos, in order, for a photo post (max 10). imageUrl must be the first. */
  mediaUrls?: string[];
  music?: AttachedMusic | null;
  videoUrl?: string;
  /** Defaults to true — creators opt out, not in. Video posts only. */
  allowDownload?: boolean;
  style?: { preset?: string; font?: string } | null;
  /** Structured payload for chart_share posts (stored in posts.chart_data). */
  chartData?: Record<string, any>;
}) {
  const supabase = createClient();
  const styleToSave = post.type === 'text' && post.style?.preset && post.style.preset !== 'default'
    ? post.style : null;

  // Duplicate guard: if an identical post by this user landed in the last
  // ~15s (double-submit, network retry, double render), return it instead of
  // inserting a second copy. Short window so deliberate re-posts still work.
  {
    const dupContent = (post.content ?? '').trim();
    if (dupContent || post.imageUrl || post.videoUrl) {
      const since = new Date(Date.now() - 15 * 1000).toISOString();
      let dupQ = supabase
        .from('posts')
        .select('*, profile:profiles!posts_user_id_fkey(display_name, avatar_url, sun_sign)')
        .eq('user_id', post.userId)
        .eq('type', post.type)
        .eq('is_deleted', false)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(1) as any;
      if (dupContent) dupQ = dupQ.eq('content', post.content);
      if (post.imageUrl) dupQ = dupQ.eq('image_url', post.imageUrl);
      if (post.videoUrl) dupQ = dupQ.eq('video_url', post.videoUrl);
      const { data: existing } = await dupQ;
      if (existing && existing.length > 0) return existing[0];
    }
  }

  const { data, error } = await supabase
    .from('posts')
    .insert({
      user_id: post.userId,
      type: post.type,
      content: post.content,
      visibility: post.visibility,
      image_url: post.imageUrl || null,
      media_kind: post.mediaKind || null,
      ...(post.mediaUrls && post.mediaUrls.length > 0 ? { media_urls: post.mediaUrls.slice(0, MAX_POST_IMAGES) } : {}),
      ...musicColumns(post.music),
      video_url: post.videoUrl || null,
      allow_download: post.allowDownload !== false,
      style: styleToSave,
      ...(post.chartData ? { chart_data: post.chartData } : {}),
      // Set explicitly — the feed filters `.eq('is_deleted', false)`, so a
      // null default here would make new posts invisible.
      is_deleted: false,
    })
    .select('*, profile:profiles!posts_user_id_fkey(display_name, avatar_url)')
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function toggleReaction(postId: string, userId: string, emoji: ReactionEmoji): Promise<PostReaction[]> {
  const supabase = createClient();

  // Check if user already reacted with THIS emoji (toggle off)
  const { data: sameEmoji } = await supabase
    .from('post_reactions')
    .select('id')
    .eq('post_id', postId)
    .eq('user_id', userId)
    .eq('emoji', emoji)
    .maybeSingle();

  if (sameEmoji) {
    // User clicked the same emoji again — remove it (toggle off)
    await supabase.from('post_reactions').delete().eq('id', sameEmoji.id);
  } else {
    // Remove any existing reaction from this user on this post (enforce single reaction)
    await supabase.from('post_reactions').delete().eq('post_id', postId).eq('user_id', userId);
    // Add the new reaction
    await supabase.from('post_reactions').insert({ post_id: postId, user_id: userId, emoji });
  }

  // Return updated reactions
  const { data: allReactions } = await supabase
    .from('post_reactions')
    .select('emoji, user_id')
    .eq('post_id', postId);

  const reactionMap = new Map<ReactionEmoji, PostReaction>();
  for (const r of allReactions || []) {
    const key = r.emoji as ReactionEmoji;
    if (!reactionMap.has(key)) reactionMap.set(key, { emoji: key, count: 0, userReacted: false });
    const entry = reactionMap.get(key)!;
    entry.count++;
    if (r.user_id === userId) entry.userReacted = true;
  }

  return Array.from(reactionMap.values());
}

/**
 * Who reacted to a post, newest first, optionally filtered to one emoji.
 * Mirrors getReactorsForPost in the mobile socialFeedService.
 */
export interface ReactionUser {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  sunSign: string | null;
  emoji: ReactionEmoji;
}

export async function getReactorsForPost(
  postId: string,
  filterEmoji?: ReactionEmoji,
): Promise<ReactionUser[]> {
  const supabase = createClient();
  try {
    // NOTE: do NOT embed profiles here. post_reactions.user_id has its FK
    // into auth.users (see align-api/supabase-migration-reactions.sql),
    // which PostgREST does not expose, so `profiles:user_id(...)` fails
    // with PGRST200 and silently yields an empty list. Fetch the profiles
    // in a second query instead — works regardless of FK topology.
    let query = supabase
      .from('post_reactions')
      .select('emoji, user_id')
      .eq('post_id', postId)
      .order('created_at', { ascending: false });

    if (filterEmoji) query = query.eq('emoji', filterEmoji);

    const { data: rows, error } = await query;
    if (error) {
      console.warn('[getReactorsForPost] reactions query failed:', error.message);
      return [];
    }
    if (!rows || rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map(r => r.user_id as string)));
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url, sun_sign')
      .in('id', userIds);

    if (profileError) {
      console.warn('[getReactorsForPost] profiles query failed:', profileError.message);
    }

    const byId = new Map<string, { display_name?: string; avatar_url?: string | null; sun_sign?: string | null }>();
    for (const p of profiles || []) byId.set(p.id as string, p);

    return rows.map(r => {
      const profile = byId.get(r.user_id as string);
      return {
        userId: r.user_id as string,
        displayName: profile?.display_name || 'User',
        avatarUrl: profile?.avatar_url || null,
        sunSign: profile?.sun_sign || null,
        emoji: r.emoji as ReactionEmoji,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Post a comment, or a reply when `parentCommentId` is given. Replies are
 * one level deep — the DB rejects a reply to a reply.
 */
/**
 * Which comment table a call operates on. Community posts carry the same
 * threading / edit / mention columns as feed posts (see
 * supabase-migration-threaded-comments.sql), so one code path serves both —
 * that's what keeps the two comment experiences identical.
 */
export type CommentScope = 'post' | 'community';

const COMMENT_TABLE: Record<CommentScope, string> = {
  post: 'post_comments',
  community: 'community_post_comments',
};

export async function addComment(
  postId: string,
  userId: string,
  text: string,
  parentCommentId?: string | null,
  scope: CommentScope = 'post',
) {
  const supabase = createClient();
  const table = COMMENT_TABLE[scope];

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated — please refresh and log in again');

  const effectiveUserId = session.user.id;

  const row: Record<string, any> = { post_id: postId, user_id: effectiveUserId, text };
  if (parentCommentId) row.parent_comment_id = parentCommentId;

  const { error: insertError } = await supabase.from(table).insert(row);

  if (insertError) throw new Error(`Insert failed: ${insertError.message} (code: ${insertError.code})`);

  // Read the row back separately — a notification trigger failing on the
  // SELECT must never look like the INSERT failed.
  let readback = supabase
    .from(table)
    .select('id, created_at')
    .eq('post_id', postId)
    .eq('user_id', effectiveUserId)
    .order('created_at', { ascending: false })
    .limit(1);
  readback = parentCommentId
    ? readback.eq('parent_comment_id', parentCommentId)
    : readback.is('parent_comment_id', null);

  const [commentRes, profileRes] = await Promise.all([
    readback.maybeSingle(),
    supabase
      .from('profiles')
      .select('display_name, avatar_url')
      .eq('id', effectiveUserId)
      .single(),
  ]);

  return {
    id: commentRes.data?.id || crypto.randomUUID(),
    userId: effectiveUserId,
    userName: profileRes.data?.display_name || 'User',
    userAvatar: profileRes.data?.avatar_url || undefined,
    text,
    createdAt: commentRes.data?.created_at || new Date().toISOString(),
    parentCommentId: parentCommentId || null,
    replyCount: 0,
    isEdited: false,
  } as FeedComment;
}

const COMMENT_COLUMNS = 'id, user_id, text, created_at, parent_comment_id, reply_count, is_edited, image_url, media_kind';

async function hydrateComments(rows: any[]): Promise<FeedComment[]> {
  if (!rows.length) return [];
  const supabase = createClient();
  const userIds = Array.from(new Set(rows.map((c: any) => c.user_id)));
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url')
    .in('id', userIds);

  const profileMap: Record<string, any> = {};
  if (profiles) profiles.forEach((p: any) => { profileMap[p.id] = p; });

  return rows.map((c: any) => {
    const p = profileMap[c.user_id];
    return {
      id: c.id,
      userId: c.user_id,
      userName: p?.display_name || 'User',
      userAvatar: p?.avatar_url || undefined,
      text: c.text,
      createdAt: c.created_at,
      parentCommentId: c.parent_comment_id || null,
      replyCount: c.reply_count || 0,
      isEdited: !!c.is_edited,
      imageUrl: c.image_url || undefined,
      mediaKind: c.media_kind || undefined,
    };
  });
}

/** The slice of a post the comment sheet shows above its comments. */
export interface PostPreview {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  content: string;
  imageUrl?: string;
  videoUrl?: string;
  posterUrl?: string;
  createdAt: string;
}

/**
 * One post by id, for the comment sheet's post header. Fetched on its own so
 * a comment notification can show the post even when it's older than the
 * loaded feed page. Null when the post is gone or not visible to this user.
 */
export async function getPostPreview(postId: string): Promise<PostPreview | null> {
  const supabase = createClient();
  const { data: p, error } = await supabase
    .from('posts')
    .select('id, user_id, content, image_url, video_url, poster_url, created_at, profile:profiles!posts_user_id_fkey(display_name, avatar_url)')
    .eq('id', postId)
    .eq('is_deleted', false)
    .maybeSingle();
  if (error || !p) return null;
  const profile = (p as any).profile;
  return {
    id: p.id,
    userId: p.user_id,
    userName: profile?.display_name || 'User',
    userAvatar: profile?.avatar_url || undefined,
    content: p.content || '',
    imageUrl: p.image_url || undefined,
    videoUrl: p.video_url || undefined,
    posterUrl: p.poster_url || undefined,
    createdAt: p.created_at,
  };
}

/** Top-level comments on a post, oldest first. Replies load on demand. */
export async function getComments(postId: string, scope: CommentScope = 'post'): Promise<FeedComment[]> {
  const supabase = createClient();
  const { data: rows, error } = await supabase
    .from(COMMENT_TABLE[scope])
    .select(COMMENT_COLUMNS)
    .eq('post_id', postId)
    .eq('is_deleted', false)
    .is('parent_comment_id', null)
    .order('created_at', { ascending: true });

  if (error || !rows) return [];
  return hydrateComments(rows);
}

/** The replies under one top-level comment, oldest first. */
export async function getReplies(parentCommentId: string, scope: CommentScope = 'post'): Promise<FeedComment[]> {
  const supabase = createClient();
  const { data: rows, error } = await supabase
    .from(COMMENT_TABLE[scope])
    .select(COMMENT_COLUMNS)
    .eq('parent_comment_id', parentCommentId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true });

  if (error || !rows) return [];
  return hydrateComments(rows);
}

/** Which top-level comment a reply belongs to (notification deep-links). */
export async function getCommentParentId(commentId: string, scope: CommentScope = 'post'): Promise<string | null> {
  const supabase = createClient();
  const { data } = await supabase
    .from(COMMENT_TABLE[scope])
    .select('parent_comment_id')
    .eq('id', commentId)
    .maybeSingle();
  return (data as any)?.parent_comment_id || null;
}

/** Edit your own comment. RLS enforces ownership. */
export async function editComment(commentId: string, text: string, scope: CommentScope = 'post'): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient();
  const { error } = await supabase
    .from(COMMENT_TABLE[scope])
    .update({ text, is_edited: true, edited_at: new Date().toISOString() })
    .eq('id', commentId);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function deleteComment(commentId: string, scope: CommentScope = 'post') {
  const supabase = createClient();
  await supabase.from(COMMENT_TABLE[scope]).update({ is_deleted: true }).eq('id', commentId);
}

export async function deletePost(postId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const myId = user?.id;
  if (!myId) return { success: false, error: 'Not signed in.' };

  // Try a hard delete first (scoped to owner). .select() returns the affected
  // rows: under RLS a delete no policy permits affects 0 rows and returns NO
  // error, so we MUST check the row count — otherwise we'd report success and
  // the post would reappear on the next feed load.
  const { data: hardDeleted, error: hardErr } = await supabase
    .from('posts').delete().eq('id', postId).eq('user_id', myId).select('id');
  if (!hardErr && hardDeleted && hardDeleted.length > 0) return { success: true };

  // Fallback: soft delete (used when a hard delete is blocked by a FK to
  // reactions/comments). NOTE: once is_deleted flips true the row is no longer
  // visible under the SELECT policy, so the update's returned representation
  // comes back empty even on success — so we can't trust a row count here.
  // Instead, run the update and then verify the post is no longer active.
  const { error: softErr } = await supabase
    .from('posts').update({ is_deleted: true }).eq('id', postId).eq('user_id', myId);
  if (softErr) return { success: false, error: softErr.message };

  const { data: stillActive } = await supabase
    .from('posts').select('id').eq('id', postId).eq('is_deleted', false).maybeSingle();
  if (stillActive) {
    // Row is still active → nothing actually changed (RLS blocked the write).
    return { success: false, error: 'Delete was blocked — please try again.' };
  }
  return { success: true };
}

export async function editPost(postId: string, content: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from('posts')
    .update({ content, updated_at: new Date().toISOString() })
    .eq('id', postId);
  if (error) throw new Error(error.message);
}

export async function repostPost(userId: string, originalPost: FeedPost) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('posts')
    .insert({
      user_id: userId,
      type: originalPost.type,
      content: originalPost.content,
      visibility: 'public',
      image_url: originalPost.imageUrl || null,
      video_url: originalPost.videoUrl || null,
      ...(originalPost.mediaUrls && originalPost.mediaUrls.length > 1 ? { media_urls: originalPost.mediaUrls } : {}),
      ...musicColumns(originalPost.music),
      original_post_id: originalPost.id,
      original_user_name: originalPost.userName,
    })
    .select('*, profile:profiles!posts_user_id_fkey(display_name, avatar_url)')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function reportPost(postId: string, userId: string, reason: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from('reports')
    .insert({ post_id: postId, reporter_id: userId, reason });
  if (error) throw new Error(error.message);
}

export async function toggleBookmark(postId: string, userId: string): Promise<boolean> {
  const supabase = createClient();

  const { data: existing } = await supabase
    .from('post_bookmarks')
    .select('id')
    .eq('post_id', postId)
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) {
    await supabase.from('post_bookmarks').delete().eq('id', existing.id);
    return false; // unbookmarked
  } else {
    await supabase.from('post_bookmarks').insert({ post_id: postId, user_id: userId });
    return true; // bookmarked
  }
}

export async function getUserBookmarks(userId: string): Promise<Set<string>> {
  const supabase = createClient();
  const { data } = await supabase
    .from('post_bookmarks')
    .select('post_id')
    .eq('user_id', userId);
  return new Set((data || []).map(b => b.post_id));
}
