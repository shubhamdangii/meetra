/** Keep the explicitly identified staging fixture out of the customer directory without deleting its account. */
export function isSyntheticDirectoryHost(name: string, bio: string, staging: boolean) {
  return staging && name.trim().toLowerCase() === "qa host" && bio.trim().toLowerCase() === "synthetic staging-only host for manual qa.";
}

/** Suppress the known placeholder bio, not genuine user-authored biographies. */
export function publicDirectoryBio(bio: string) {
  const cleaned = bio.trim();
  return cleaned.toLowerCase() === "ghgh" ? "" : cleaned;
}
