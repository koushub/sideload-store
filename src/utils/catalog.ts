import bundledCatalogRaw from "../../Catalog/catalog.json";
import type { CatalogItem } from "../types";

export function validateCatalog(data: unknown): CatalogItem[] | null {
  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }

  const valid: CatalogItem[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    if (
      typeof item.id === "string" &&
      item.id.trim() &&
      typeof item.name === "string" &&
      item.name.trim() &&
      typeof item.repo === "string" &&
      item.repo.includes("/") &&
      typeof item.category === "string" &&
      item.category.trim() &&
      typeof item.tagline === "string"
    ) {
      valid.push({
        id: item.id.trim(),
        name: item.name.trim(),
        repo: item.repo.trim(),
        category: item.category.trim(),
        featured: Boolean(item.featured),
        tagline: item.tagline.trim(),
      });
    }
  }

  return valid.length > 0 ? valid : null;
}

export const BUNDLED_CATALOG: CatalogItem[] =
  validateCatalog(bundledCatalogRaw) ?? [];

export async function fetchRemoteCatalog(url: string): Promise<CatalogItem[]> {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error("Remote catalog URL is empty.");
  }

  const response = await fetch(trimmed, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to fetch catalog (HTTP ${response.status}).`);
  }

  const json: unknown = await response.json();
  const parsed = validateCatalog(json);
  if (!parsed) {
    throw new Error(
      "Invalid catalog format: expected a non-empty JSON array of catalog items.",
    );
  }
  return parsed;
}
