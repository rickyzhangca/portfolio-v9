import { describe, expect, it } from "vitest";
import { ID1_SIZE } from "@/lib/id1";
import { initialItems } from "../home-scene";
import { id1Item, profilePicItem } from "./single-items-profile";

describe("ID-1 on the desk", () => {
  it("replaces the email and socials cards", () => {
    const ids = initialItems.map((item) => item.id);
    expect(ids).toContain("id1-item");
    expect(ids).not.toContain("email-item");
    expect(ids).not.toContain("socials-item");
  });

  it("sits beside the profile badge, centred on it in 90° plan view, above the folders", () => {
    const badge = profilePicItem.card.size;
    expect(id1Item.card.size).toEqual(ID1_SIZE);
    expect(id1Item.position.x).toBeGreaterThan(
      profilePicItem.position.x + (badge.width ?? 0)
    );
    expect(id1Item.position.y + ID1_SIZE.height / 2).toBe(
      profilePicItem.position.y + (badge.height ?? 0) / 2
    );
    const folders = initialItems.filter((item) => item.kind === "stack");
    for (const folder of folders) {
      expect(folder.position.y).toBeGreaterThan(
        id1Item.position.y + ID1_SIZE.height
      );
    }
  });
});
