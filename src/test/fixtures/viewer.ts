import type { Viewer, ViewerProfile } from "@/entities/viewer";

const DEFAULT_VIEWER_CREATED_AT = "2026-05-24T12:00:00.000Z";

export function createViewerFixture(
  id = "viewer-1",
  overrides: Partial<Viewer> = {},
): Viewer {
  return {
    id: overrides.id ?? id,
    role: overrides.role ?? "user",
    roleVersion: overrides.roleVersion ?? 1,
    email: overrides.email ?? `${id}@example.com`,
    username: overrides.username ?? id,
    createdAt: overrides.createdAt ?? DEFAULT_VIEWER_CREATED_AT,
  };
}

export function createViewerWithUsername(
  username = "alice",
  overrides: Partial<Viewer> = {},
): Viewer {
  return createViewerFixture(`viewer-${username}`, {
    username,
    email: `${username}@example.com`,
    ...overrides,
  });
}

export function createViewerProfileFixture(
  overrides: Partial<ViewerProfile> = {},
): ViewerProfile {
  return {
    id: "alice-id",
    username: "alice",
    displayName: "Alice",
    bio: "",
    country: "",
    countryCode: "",
    stateProvince: "",
    city: "",
    avatarUrl: "",
    providerAvatarUrl: "",
    avatarSource: "none",
    authProvider: "password",
    createdAt: DEFAULT_VIEWER_CREATED_AT,
    stats: {
      eloRating: 1000,
      globalRank: null,
      globalPlayersCount: null,
      regionalRank: null,
      regionalPlayersCount: null,
      winRate: 0,
      totalMatches: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      avgSolutionTimeSeconds: null,
      maxWinStreak: 0,
    },
    eloHistory: [],
    topLanguages: [],
    recentMatches: [],
    ...overrides,
  };
}
