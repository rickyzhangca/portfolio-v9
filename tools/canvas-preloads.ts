interface ManifestChunk {
  file: string;
  imports?: string[];
}

export function getCanvasPreloads(manifest: Record<string, ManifestChunk>) {
  const collectFiles = (entry: string) => {
    const files = new Set<string>();
    const collect = (key: string) => {
      const chunk = manifest[key];
      if (!chunk) {
        throw new Error(`Missing chunk in manifest: ${key}`);
      }
      if (files.has(chunk.file)) {
        return;
      }
      files.add(chunk.file);
      for (const dependency of chunk.imports ?? []) {
        collect(dependency);
      }
    };
    collect(entry);
    return files;
  };
  const compact = collectFiles("src/app-compact.tsx");
  const desktop = collectFiles("src/app-desktop.tsx");
  const shell = collectFiles(
    "src/router/root.tsx?__react-router-build-client-route"
  );
  return {
    shared: [...compact].filter((file) => desktop.has(file)),
    viewportOnly: [
      ...[...compact].filter((file) => !desktop.has(file)),
      ...[...desktop].filter((file) => !compact.has(file)),
    ].filter((file) => !shell.has(file)),
  };
}
