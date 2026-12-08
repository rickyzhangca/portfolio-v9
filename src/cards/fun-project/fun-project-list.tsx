import { ArrowUpRightIcon } from "@phosphor-icons/react";
import type { FunProjectCardContent } from "@/cards/registry";
import { FUN_LIST } from "@/lib/fun-project-list";

/**
 * Phones get no SV-1: each project is one row, its mark, name and status,
 * linking straight to the project.
 */
export const FunProjectList = ({
  content,
  width,
}: {
  content: FunProjectCardContent;
  width: number;
}) => (
  <div
    className="bg-background2 outline-border rounded-3xl px-4 py-3 shadow-[0_16px_16px_rgba(0,0,0,0.08)] outline"
    data-fun-project-list=""
    style={{ width }}
  >
    <h2 className="text-foreground1/65 flex h-[44px] items-center px-1 text-sm font-medium">
      Fun projects
    </h2>
    <ul>
      {content.items.map((item) => (
        <li key={item.title} style={{ height: FUN_LIST.row }}>
          <a
            className="flex h-full items-center gap-3 rounded-2xl px-1 active:bg-black/5"
            href={item.link?.url}
            rel="noopener noreferrer"
            target="_blank"
          >
            <img
              alt=""
              className="size-8 shrink-0 object-contain"
              decoding="async"
              height={32}
              loading="lazy"
              src={item.logo}
              width={32}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{item.title}</span>
              <span className="text-foreground1/65 block text-xs">
                {item.status}
              </span>
            </span>
            {item.link ? (
              <ArrowUpRightIcon className="text-foreground1/50 shrink-0" />
            ) : null}
          </a>
        </li>
      ))}
    </ul>
  </div>
);
