import { ID1_COPY, ID1_MAIL, ID1_TRAVEL } from "@/lib/id1";
import { tw } from "@/lib/utils";
import type { Id1ControlProps } from "./id1-card-controls";
import { BAKE_STYLE, FOCUS_RING, keyStyle, keysAt } from "./id1-card-styles";
import { CopyGlyph, MailGlyph } from "./id1-glyphs";

interface Id1CopyKeyProps {
  copyDip: number;
  copyProps: Id1ControlProps;
  isDomHidden: boolean;
}

export const renderId1CopyKey = ({
  copyDip,
  copyProps,
  isDomHidden,
}: Id1CopyKeyProps) => (
  <button
    aria-label="Copy email address"
    className={tw(
      "no-drag absolute flex cursor-pointer items-center justify-center rounded-full",
      FOCUS_RING
    )}
    data-id1-part="copy"
    style={{
      height: ID1_COPY.size,
      left: ID1_COPY.x,
      top: ID1_COPY.y,
      width: ID1_COPY.size,
    }}
    type="button"
    {...copyProps}
  >
    <span
      aria-hidden="true"
      className={tw(
        "pointer-events-none absolute inset-0 overflow-hidden rounded-full",
        isDomHidden && "opacity-0"
      )}
    >
      <span
        className="absolute inset-0 transition-[filter,transform] duration-75"
        style={{
          ...keysAt(ID1_COPY.x, ID1_COPY.y),
          filter: `${BAKE_STYLE.filter} brightness(${1 - copyDip * 0.04})`,
          transform:
            copyDip > 0
              ? `translateY(${(copyDip * 0.2).toFixed(2)}px) scale(${1 - copyDip * 0.008})`
              : undefined,
        }}
      />
    </span>
    <span
      aria-hidden="true"
      className={tw(
        "pointer-events-none relative flex items-center justify-center",
        !isDomHidden && "transition-transform duration-75"
      )}
      data-id1-copy-icon
      style={{
        ...keyStyle(copyDip, ID1_TRAVEL.copyPressed),
        transform:
          !isDomHidden && copyDip > 0
            ? `translateY(${(copyDip * 0.25).toFixed(2)}px)`
            : undefined,
      }}
    >
      <CopyGlyph />
    </span>
  </button>
);

interface Id1MailKeyProps {
  email: string;
  isDomHidden: boolean;
  mailDip: number;
  mailProps: Id1ControlProps;
}

export const renderId1MailKey = ({
  email,
  isDomHidden,
  mailDip,
  mailProps,
}: Id1MailKeyProps) => (
  <a
    aria-label="Send email"
    className={tw(
      "no-drag absolute flex cursor-pointer items-center justify-center rounded-full",
      FOCUS_RING
    )}
    data-id1-part="mail"
    href={`mailto:${email}`}
    style={{
      height: ID1_MAIL.size,
      left: ID1_MAIL.x,
      top: ID1_MAIL.y,
      width: ID1_MAIL.size,
    }}
    {...mailProps}
  >
    <span
      aria-hidden="true"
      className={tw(
        "pointer-events-none absolute inset-0 overflow-hidden rounded-full",
        isDomHidden && "opacity-0"
      )}
    >
      <span
        className="absolute inset-0 transition-[filter,transform] duration-75"
        style={{
          ...keysAt(ID1_MAIL.x, ID1_MAIL.y),
          filter: `${BAKE_STYLE.filter} brightness(${1 - mailDip * 0.035})`,
          transform:
            mailDip > 0
              ? `translateY(${(mailDip * 0.2).toFixed(2)}px) scale(${1 - mailDip * 0.007})`
              : undefined,
        }}
      />
    </span>
    <span
      aria-hidden="true"
      className={tw(
        "pointer-events-none relative flex items-center justify-center",
        !isDomHidden && "transition-transform duration-75"
      )}
      data-id1-mail-icon
      style={{
        ...keyStyle(mailDip, ID1_TRAVEL.mailPressed),
        transform:
          !isDomHidden && mailDip > 0
            ? `translateY(${(mailDip * 0.25).toFixed(2)}px)`
            : undefined,
      }}
    >
      <MailGlyph />
    </span>
  </a>
);
