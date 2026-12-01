import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function embedPreviewPlaceholders(html: string): string {
  return html.replace(
    /https:\/\/placehold\.co\/(\d+)x(\d+)/g,
    (_match, width, height) => {
      const fontSize = Math.max(12, Math.floor(Number(width) * 0.15));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f5f5f5"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" fill="#888">${width} × ${height}</text></svg>`;
      return "data:image/svg+xml," + encodeURIComponent(svg);
    },
  );
}
