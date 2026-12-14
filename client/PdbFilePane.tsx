import { createViewer } from "3dmol";
import { useEffect, useRef, useState } from "react";

export function PdbFilePane({ data, format = "pdb" }: { data: Uint8Array; format?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!host.current) return;
    setError("");
    let viewer: ReturnType<typeof createViewer> | undefined;
    try {
      viewer = createViewer(host.current, { backgroundAlpha: 0, disableFog: true });
      const model = viewer.addModel(new TextDecoder().decode(data), format);
      if (!model.selectedAtoms({}).length) {
        viewer.destroy();
        setError(format === "pdb" ? "This PDB file contains no readable atoms." : "This structure contains no readable atoms.");
        return;
      }
      if (model.selectedAtoms({ atom: "CA", hetflag: false }).length > 1) {
        viewer.setStyle({ hetflag: false }, { cartoon: { color: "spectrum" } });
        viewer.setStyle({ hetflag: true }, { stick: {} });
      } else {
        viewer.setStyle({}, { stick: {}, sphere: { scale: 0.25 } });
      }
      viewer.zoomTo();
      viewer.render();
    } catch {
      viewer?.destroy();
      setError(format === "pdb" ? "Could not render the PDB structure. Check that WebGL is available." : "Could not render this structure. Check that WebGL is available.");
    }
    return () => { viewer?.destroy(); };
  }, [data, format]);

  return <div style={{ position: "relative", height: "100%", minHeight: 0 }}>
    <div ref={host} role="img" aria-label={format === "pdb" ? "Interactive PDB structure" : "Interactive molecular structure"} style={{ position: "absolute", inset: 0 }} />
    {error && <p role="alert" style={{ position: "relative", margin: "12px", color: "var(--dsw-alias-state-error-primary)" }}>
      {error}
    </p>}
  </div>;
}
