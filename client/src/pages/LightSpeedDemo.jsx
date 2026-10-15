import { LightSpeed } from "../components/ui/light-speed.jsx";

// Local demo of the warp-tunnel effect. Open it at /demo-light. To drop it, delete this file, the light-speed file in
// components/ui and the /demo-light route in App.jsx.
export default function LightSpeedDemo() {
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#04100d]">
      <LightSpeed />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-4xl font-bold text-white md:text-6xl">ITG Assistant</h1>
        <p className="mt-3 max-w-md text-emerald-100/80">Your calm, intelligent companion for the day.</p>
      </div>
    </div>
  );
}
