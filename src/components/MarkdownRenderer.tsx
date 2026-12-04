import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { openExternalUrl } from "../api";

interface MarkdownRendererProps {
  content: string;
  owner: string;
  repo: string;
  branch?: string;
}

function resolveGitHubImageUrl(
  src: string | undefined,
  owner: string,
  repo: string,
  branch: string,
): string | undefined {
  if (!src) return undefined;
  const trimmed = src.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:")
  ) {
    return trimmed;
  }
  const cleanPath = trimmed.replace(/^\.?\//, "");
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
}

function resolveGitHubLinkUrl(
  href: string | undefined,
  owner: string,
  repo: string,
  branch: string,
): string | undefined {
  if (!href) return undefined;
  const trimmed = href.trim();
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
  const cleanPath = trimmed.replace(/^\.?\//, "");
  return `https://github.com/${owner}/${repo}/blob/${branch}/${cleanPath}`;
}

export function MarkdownRenderer({
  content,
  owner,
  repo,
  branch = "main",
}: MarkdownRendererProps) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-[#D4D4D8]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-display-condensed mt-4 border-b border-[#2A2A2D] pb-1.5 text-2xl font-bold text-[#F3F3EE] first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display-condensed mt-4 border-b border-[#2A2A2D] pb-1 text-xl font-bold text-[#F3F3EE] first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3 text-base font-bold text-[#F3F3EE]">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-2.5 text-sm font-bold text-[#F3F3EE]">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="leading-relaxed text-[#D4D4D8]">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc space-y-1 pl-5 text-[#D4D4D8]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1 pl-5 text-[#D4D4D8]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[#7B7EF8] bg-[#121212] px-3.5 py-2 text-[#A1A1AA]">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-[#2A2A2D]" />,
          a: ({ href, children }) => {
            const resolved = resolveGitHubLinkUrl(href, owner, repo, branch);
            return (
              <a
                href={resolved ?? "#"}
                onClick={(e) => {
                  e.preventDefault();
                  if (resolved) void openExternalUrl(resolved);
                }}
                className="font-medium text-[#FF6B57] underline decoration-[#FF6B57]/50 underline-offset-2 transition hover:text-[#ff8575]"
              >
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => {
            const resolved = resolveGitHubImageUrl(src, owner, repo, branch);
            if (!resolved) return null;
            return (
              <img
                src={resolved}
                alt={alt ?? ""}
                loading="lazy"
                className="my-2 max-h-80 max-w-full rounded-xl border border-[#2A2A2D] bg-[#121212] object-contain"
              />
            );
          },
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className && className.startsWith("language-"));
            if (isBlock) {
              return (
                <code
                  className={`font-mono text-xs text-[#C5D6D0] ${className ?? ""}`}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded bg-[#121212] px-1.5 py-0.5 font-mono text-xs text-[#C5D6D0] border border-[#2A2A2D]"
                {...props}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-xl border border-[#2A2A2D] bg-[#121212] p-3.5 font-mono text-xs leading-relaxed text-[#C5D6D0]">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-[#2A2A2D] bg-[#121212]">
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-[#2A2A2D] bg-[#161618] font-mono uppercase tracking-wider text-[#F3F3EE]">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-[#2A2A2D]">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="transition hover:bg-[#1B1B1D]">{children}</tr>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2.5 font-semibold">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3.5 py-2 text-[#D4D4D8]">{children}</td>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
