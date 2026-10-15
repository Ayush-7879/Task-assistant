import { SplineScene } from "../components/ui/splite.jsx";
import { Card } from "../components/ui/card.jsx";
import { Spotlight } from "../components/ui/spotlight.jsx";

// Local demo of the interactive 3D hero card. Open it at /demo-3d. To drop it, delete this file, the three files in
// components/ui, lib/utils.js, the /demo-3d route in App.jsx and the three Spline/framer-motion packages.
export default function Spline3dDemo() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <Card className="relative h-[500px] w-full overflow-hidden bg-black/[0.96]">
        <Spotlight className="-top-40 left-0 md:-top-20 md:left-60" />

        <div className="flex h-full flex-col md:flex-row">
          <div className="relative z-10 flex flex-1 flex-col justify-center p-8">
            <h1 className="bg-gradient-to-b from-neutral-50 to-neutral-400 bg-clip-text text-4xl font-bold text-transparent md:text-5xl">
              Interactive 3D
            </h1>
            <p className="mt-4 max-w-lg text-neutral-300">
              Bring your UI to life with beautiful 3D scenes. Create immersive experiences that capture attention and
              enhance your design.
            </p>
          </div>

          <div className="relative flex-1">
            <SplineScene
              scene="https://prod.spline.design/kZDDjO5HuC9GJUM2/scene.splinecode"
              className="h-full w-full"
            />
          </div>
        </div>
      </Card>
    </main>
  );
}
