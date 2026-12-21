// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { viewer, atoms } = vi.hoisted(() => ({
  viewer: {
    addModel: vi.fn(),
    setStyle: vi.fn(),
    zoomTo: vi.fn(),
    render: vi.fn(),
    destroy: vi.fn(),
  },
  atoms: vi.fn(),
}));
vi.mock("3dmol", () => ({ createViewer: () => viewer }));
import { PdbFilePane } from "../client/PdbFilePane";
import { render } from "./render";

describe("PDB preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    viewer.addModel.mockReturnValue({ selectedAtoms: atoms });
  });

  function mount(pdb: string) {
    return render(<PdbFilePane data={new TextEncoder().encode(pdb)} />);
  }

  it("passes the complete file to 3Dmol, renders it, and destroys the viewer on exit", async () => {
    const pdb = "ATOM      1  CA  ALA A   1       0.000   0.000   0.000\nEND";
    atoms.mockReturnValue([{}]);
    const dispose = await mount(pdb);
    expect(viewer.addModel).toHaveBeenCalledWith(pdb, "pdb");
    expect(viewer.render).toHaveBeenCalledOnce();
    dispose();
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it("draws proteins as cartoons and non-protein atoms as sticks", async () => {
    atoms.mockReturnValue([{}, {}]);
    const dispose = await mount("ATOM coordinates");
    expect(viewer.setStyle).toHaveBeenCalledWith(
      { hetflag: false },
      { cartoon: { color: "spectrum" } },
    );
    expect(viewer.setStyle).toHaveBeenCalledWith(
      { hetflag: true },
      { stick: {} },
    );
    dispose();
  });

  it("does not leave an empty WebGL canvas for a file without atoms", async () => {
    atoms.mockReturnValue([]);
    await mount("HEADER    NO ATOM COORDINATES");
    expect(viewer.render).not.toHaveBeenCalled();
    expect(viewer.destroy).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      "This PDB file contains no readable atoms.",
    );
  });
});
