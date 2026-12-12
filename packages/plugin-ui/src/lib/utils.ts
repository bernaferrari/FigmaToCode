import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function placeholderSource(width: string, height: string) {
  const fontSize = Math.max(12, Math.floor(Number(width) * 0.15));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f5f5f5"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" fill="#888">${width} × ${height}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

// Only the generator's image and background attributes contain placeholders.
// A designer may have typed the same URL into a text layer or link.
export function embedPreviewPlaceholders(html: string): string {
  if (!html.includes("https://placehold.co/")) return html;
  return html.replace(/<(?:img|div)\b[^>]*>/g, (tag) =>
    tag
      .replace(
        / src="https:\/\/placehold\.co\/(\d+)x(\d+)"/g,
        (_, width, height) => ` src="${placeholderSource(width, height)}"`,
      )
      .replace(/ style="[^"]*"/g, (style) =>
        style.replace(
          /url\(https:\/\/placehold\.co\/(\d+)x(\d+)\)/g,
          (_, width, height) => `url(${placeholderSource(width, height)})`,
        ),
      ),
  );
}
