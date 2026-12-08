import React from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ConceptVoteBoard } from "@/components/organisms/ConceptVoteBoard";
import {
  createInitialDemoBundle,
  demoSelectConceptWinner,
  demoVoteConcept,
} from "@/lib/demo/demo-store";
import type { ReviewBundle } from "@/lib/domain/types";

describe("Phase 3.2 A/B Concept Vote Mode", () => {
  it("renders concepts side by side, handles votes, winner selection, and frame inspection", async () => {
    const onVote = vi.fn(async () => {});
    const onWinner = vi.fn(async () => {});
    const onInspect = vi.fn();

    render(
      <ConceptVoteBoard
        version={{
          id: "v1",
          project_id: "p1",
          version_number: 1,
          round_number: 0,
          label: "v1",
          notes: "Pick a direction",
          status: "in_review",
          approved_by_name: null,
          approved_at: null,
          approval_statement: null,
          approval_method: null,
          approval_source: null,
          approval_note: null,
          version_mode: "concept_vote",
          winning_frame_id: "f2",
          created_at: "2026-12-08T00:00:00Z",
        }}
        frames={[
          {
            id: "f1",
            version_id: "v1",
            project_id: "p1",
            title: "Minimal Editorial",
            media_type: "image",
            image_path: "/demo/kopikita-v1-hero.svg",
            width_px: 1440,
            height_px: 900,
            frame_meta: null,
            sort_order: 0,
          },
          {
            id: "f2",
            version_id: "v1",
            project_id: "p1",
            title: "Bold Craft",
            media_type: "image",
            image_path: "/demo/kopikita-v2-hero.svg",
            width_px: 1440,
            height_px: 900,
            frame_meta: null,
            sort_order: 1,
          },
        ]}
        conceptVotes={[
          { frame_id: "f1", count: 1, viewer_voted: true },
          { frame_id: "f2", count: 3, viewer_voted: false },
        ]}
        actorRole="owner"
        locked={false}
        onVoteConcept={onVote}
        onSelectWinner={onWinner}
        onInspectFrame={onInspect}
      />
    );

    expect(screen.getByText("Konsep A")).toBeInTheDocument();
    expect(screen.getByText("Konsep B")).toBeInTheDocument();
    expect(screen.getByText("4 suara")).toBeInTheDocument();
    expect(screen.getByText("Pemenang")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Pilih Konsep/ }));
    });
    expect(onVote).toHaveBeenCalledWith("v1", "f2");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Tetapkan Pemenang/ }));
    });
    expect(onWinner).toHaveBeenCalledWith("v1", "f1");

    fireEvent.click(screen.getAllByRole("button", { name: /Detail & Pin/ })[0]);
    expect(onInspect).toHaveBeenCalledWith("f1");
  });

  it("demoVoteConcept & demoSelectConceptWinner switch votes cleanly and enforce role", () => {
    const base = createInitialDemoBundle("client");
    const v2Id = base.versions[1].id;
    const fIds = base.frames.filter((f) => f.version_id === v2Id).map((f) => f.id);
    const conceptBundle: ReviewBundle = {
      ...base,
      versions: base.versions.map((v) =>
        v.id === v2Id ? { ...v, version_mode: "concept_vote" } : v
      ),
    };

    const afterVote = demoVoteConcept(conceptBundle, v2Id, fIds[0]);
    expect(afterVote.conceptVotes).toEqual([{ frame_id: fIds[0], count: 1, viewer_voted: true }]);

    // Toggling the same concept removes the vote
    const afterToggleOff = demoVoteConcept(afterVote, v2Id, fIds[0]);
    expect(afterToggleOff.conceptVotes).toEqual([]);

    expect(() => demoSelectConceptWinner(afterVote, v2Id, fIds[0])).toThrow(/pemilik proyek/);

    const ownerBundle: ReviewBundle = { ...afterVote, actor: { role: "owner", name: "Raka" } };
    const afterWinner = demoSelectConceptWinner(ownerBundle, v2Id, fIds[0]);
    expect(afterWinner.versions[1].winning_frame_id).toBe(fIds[0]);
  });
});
