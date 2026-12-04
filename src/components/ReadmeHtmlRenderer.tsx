import { useMemo } from "react";
import DOMPurify from "dompurify";
import { openExternalUrl } from "../api";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface ReadmeHtmlRendererProps {
  html: string;
  owner: string;
  repo: string;
  branch?: string;
}

function resolveRawUrl(
  raw: string,
  owner: string,
  repo: string,
  branch: string,
): string {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  const clean = trimmed.replace(/^\/+/, "").replace(/^\.\//, "");
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${clean}`;
}

function resolveGitHubHref(
  raw: string,
  owner: string,
  repo: string,
  branch: string,
): string {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("mailto:")
  ) {
    return trimmed;
  }
  if (trimmed.startsWith("#")) {
    return `https://github.com/${owner}/${repo}${trimmed}`;
  }
  const clean = trimmed.replace(/^\/+/, "").replace(/^\.\//, "");
  return `https://github.com/${owner}/${repo}/blob/${branch}/${clean}`;
}

export function ReadmeHtmlRenderer({
  html,
  owner,
  repo,
  branch = "HEAD",
}: ReadmeHtmlRendererProps) {
  const { sanitizedHtml, isEmpty } = useMemo(() => {
    const clean = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["align", "target"],
    });

    const parser = new DOMParser();
    const doc = parser.parseFromString(clean, "text/html");

    // Strip only leaf <p> or <ul> translation link lists (never outer <div> wrappers)
    for (const container of Array.from(doc.querySelectorAll("p, ul"))) {
      if (container.querySelector("img, h1, h2, h3, h4, table, pre")) {
        continue;
      }
      const links = Array.from(container.querySelectorAll("a"));
      const readmeLangLinks = links.filter((a) => {
        const href = (a.getAttribute("href") ?? "").toLowerCase();
        return /readme[-_.][a-z]{2}/.test(href) || href.includes("/readme-");
      });
      if (readmeLangLinks.length >= 4 && readmeLangLinks.length >= links.length * 0.6) {
        container.remove();
      }
    }

    // Rewrite relative image srcs
    for (const img of Array.from(doc.querySelectorAll("img"))) {
      const src = img.getAttribute("src");
      if (src) {
        img.setAttribute("src", resolveRawUrl(src, owner, repo, branch));
      }
      img.setAttribute("loading", "lazy");
    }

    // Rewrite relative links
    for (const anchor of Array.from(doc.querySelectorAll("a"))) {
      const href = anchor.getAttribute("href");
      if (href) {
        anchor.setAttribute("href", resolveGitHubHref(href, owner, repo, branch));
      }
    }

    const bodyHtml = doc.body.innerHTML;
    const hasText = (doc.body.textContent ?? "").trim().length > 0;
    const hasMedia = doc.body.querySelector("img, table, pre") !== null;
    return {
      sanitizedHtml: bodyHtml,
      isEmpty: !hasText && !hasMedia,
    };
  }, [html, owner, repo, branch]);

  if (isEmpty) {
    return (
      <MarkdownRenderer
        content={html}
        owner={owner}
        repo={repo}
        branch={branch}
      />
    );
  }

  return (
    <div
      className="readme-html"
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        const anchor = target?.closest("a");
        if (!anchor) return;
        const href = anchor.getAttribute("href");
        if (href && (href.startsWith("http://") || href.startsWith("https://"))) {
          e.preventDefault();
          void openExternalUrl(href);
        }
      }}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}
