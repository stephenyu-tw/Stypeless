export interface Policies {
  zeroDataRetention: boolean;
  piiRedaction: boolean;
  localOnly: boolean;
  defaultKeigo: string;
  defaultProfile: string;
}

export function mergePolicies(current: Policies, patch: Partial<Policies>): Policies {
  return {
    zeroDataRetention: typeof patch.zeroDataRetention === "boolean" ? patch.zeroDataRetention : current.zeroDataRetention,
    piiRedaction: typeof patch.piiRedaction === "boolean" ? patch.piiRedaction : current.piiRedaction,
    localOnly: typeof patch.localOnly === "boolean" ? patch.localOnly : current.localOnly,
    defaultKeigo: typeof patch.defaultKeigo === "string" && patch.defaultKeigo ? patch.defaultKeigo : current.defaultKeigo,
    defaultProfile: typeof patch.defaultProfile === "string" && patch.defaultProfile ? patch.defaultProfile : current.defaultProfile,
  };
}
