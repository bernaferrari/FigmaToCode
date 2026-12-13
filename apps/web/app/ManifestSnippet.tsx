import manifest from "../../../manifest.json";

export function ManifestSnippet() {
  return (
    <div className="manifest">
      <span>manifest.json</span>
      <pre aria-label="Plugin network configuration">
        <code>
          {JSON.stringify(
            {
              permissions: manifest.permissions,
              networkAccess: manifest.networkAccess,
            },
            null,
            2,
          )}
        </code>
      </pre>
    </div>
  );
}
