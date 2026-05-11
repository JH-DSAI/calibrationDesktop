// Scaffold placeholder view. Plans 02-04 / 02-05 / 02-06 replace this with the
// New Job / Progress / Results views. The probe element below exists solely so a
// human running `npm run dev` can confirm Tailwind v4 @theme tokens compile and
// the JHU Heritage Blue background paints `#002D72`.
import type { ResultJson } from "@shared/contracts";
import { IPC } from "@shared/ipc-channels";

// Touch the imports so tree-shaking doesn't drop them before downstream plans
// wire real consumers. Compile-time only — no runtime side effects.
type _ImportsExist = [ResultJson, typeof IPC];

export default function App(): JSX.Element {
  return (
    <main className="min-h-screen bg-gray-50 p-8">
      <h1 className="font-display text-2xl font-semibold leading-tight text-gray-900">
        VA-Calibration Desktop
      </h1>
      <p className="mt-2 font-sans text-sm text-gray-600">
        Scaffold placeholder — the real views land in Plans 02-04 / 02-05 / 02-06.
      </p>
      <div
        data-probe="jhu-heritage"
        className="mt-6 inline-block rounded bg-jhu-heritage p-4 font-display text-white"
      >
        Heritage Blue probe
      </div>
    </main>
  );
}
