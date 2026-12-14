import { beforeEach, describe, expect, it, vi } from "vitest";

const { viewer, atoms, host, setError, effect } = vi.hoisted(() => ({
  viewer: {
    addModel: vi.fn(), setStyle: vi.fn(), zoomTo: vi.fn(),
    render: vi.fn(), destroy: vi.fn(),
  },
  atoms: vi.fn(),
  host: {},
  setError: vi.fn(),
  effect: vi.fn<(run: () => (() => void) | undefined) => void>(),
}));
vi.mock("3dmol", () => ({ createViewer: () => viewer }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: effect,
  useRef: () => ({ current: host }),
  useState: () => ["", setError],
}));

import { PdbFilePane } from "../client/PdbFilePane";

describe("PDB preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    viewer.addModel.mockReturnValue({ selectedAtoms: atoms });
  });

  function mount(pdb: string) {
    PdbFilePane({ data: new TextEncoder().encode(pdb) });
    return effect.mock.calls[0][0]();
  }

  it("passes the complete file to 3Dmol, renders it, and destroys the viewer on exit", () => {
    const pdb = "ATOM      1  CA  ALA A   1       0.000   0.000   0.000\nEND";
    atoms.mockReturnValue([{}]);
    const dispose = mount(pdb);
    expect(viewer.addModel).toHaveBeenCalledWith(pdb, "pdb");
    expect(viewer.render).toHaveBeenCalledOnce();
    dispose?.();
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it("draws proteins as cartoons and non-protein atoms as sticks", () => {
    atoms.mockReturnValue([{}, {}]);
    const dispose = mount("ATOM coordinates");
    expect(viewer.setStyle).toHaveBeenCalledWith({ hetflag: false }, { cartoon: { color: "spectrum" } });
    expect(viewer.setStyle).toHaveBeenCalledWith({ hetflag: true }, { stick: {} });
    dispose?.();
  });

  it("does not leave an empty WebGL canvas for a file without atoms", () => {
    atoms.mockReturnValue([]);
    mount("HEADER    NO ATOM COORDINATES");
    expect(viewer.render).not.toHaveBeenCalled();
    expect(viewer.destroy).toHaveBeenCalledOnce();
    expect(setError).toHaveBeenLastCalledWith("This PDB file contains no readable atoms.");
  });
});
