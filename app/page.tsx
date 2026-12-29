import OpenCiteApp from "@/components/OpenCiteApp";
import ToastHost from "@/components/ToastHost";
import { WorkspaceProvider } from "@/lib/workspace";

export default function Page() {
  return (
    <WorkspaceProvider>
      <div className="site-shell">
        <div className="ambient" aria-hidden="true">
          <span className="ambient-blob ambient-blob-one" />
          <span className="ambient-blob ambient-blob-two" />
          <span className="ambient-blob ambient-blob-three" />
          <span className="ambient-grid" />
        </div>
        <OpenCiteApp />
        <ToastHost />
      </div>
    </WorkspaceProvider>
  );
}
