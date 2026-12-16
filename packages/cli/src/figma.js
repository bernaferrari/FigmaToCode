import { inspect } from "@figma-to-code/core";

function source(url) {
  const parsed = new URL(url);
  const key = /^\/(?:design|file)\/([a-zA-Z0-9]+)\//.exec(parsed.pathname)?.[1];
  const id = parsed.searchParams.get("node-id")?.replaceAll("-", ":");
  if (
    parsed.protocol !== "https:" ||
    !["figma.com", "www.figma.com"].includes(parsed.hostname) ||
    !key ||
    !id
  )
    throw Error("Copy a Figma design link with node-id");
  return { key, id };
}
async function request(path) {
  const token = process.env.FIGMA_TOKEN;
  if (!token)
    throw Error("Set FIGMA_TOKEN for Figma URLs, or supply local JSON");
  const result = await fetch("https://api.figma.com/v1/files/" + path, {
    headers: { "X-Figma-Token": token },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!result.ok) throw Error("Figma returned HTTP " + result.status);
  return result.json();
}
export async function fetchDesign(url) {
  const { key, id } = source(url);
  return request(
    key + "/nodes?" + new URLSearchParams({ ids: id, geometry: "paths" }),
  );
}
export async function exportAssets(url) {
  const { key } = source(url);
  const { assets } = inspect(await fetchDesign(url));
  if (!assets.length) return { assets };
  const { meta } = await request(key + "/images");
  return {
    assets: assets.map((asset) => ({
      ...asset,
      url: meta.images[asset.imageRef] ?? null,
    })),
  };
}
