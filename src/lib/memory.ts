export class ObjectUrlRegistry {
  private readonly scopes = new Map<string, Set<string>>();

  create(blob: Blob, scope = 'global'): string {
    const url = URL.createObjectURL(blob);
    let bucket = this.scopes.get(scope);
    if (!bucket) {
      bucket = new Set<string>();
      this.scopes.set(scope, bucket);
    }
    bucket.add(url);
    return url;
  }

  revoke(url: string | null | undefined, scope?: string): void {
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore already-revoked or invalid URLs during teardown.
    }
    if (scope) {
      this.scopes.get(scope)?.delete(url);
      return;
    }
    for (const bucket of this.scopes.values()) {
      bucket.delete(url);
    }
  }

  revokeScope(scope: string): void {
    const bucket = this.scopes.get(scope);
    if (!bucket) return;
    for (const url of bucket) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore already-revoked URLs.
      }
    }
    bucket.clear();
  }

  revokeAll(): void {
    for (const scope of this.scopes.keys()) {
      this.revokeScope(scope);
    }
  }

  count(scope?: string): number {
    if (scope) {
      return this.scopes.get(scope)?.size ?? 0;
    }
    let total = 0;
    for (const bucket of this.scopes.values()) {
      total += bucket.size;
    }
    return total;
  }
}

export const objectUrls = new ObjectUrlRegistry();
