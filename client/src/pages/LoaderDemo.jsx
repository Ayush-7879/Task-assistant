import Loader from "../components/ui/3d-box-loader-animation.jsx";

// Local demo of the 3D box loader. Open it at /demo-loader. To drop it, delete this file, the loader file in
// components/ui and the /demo-loader route in App.jsx.
export default function LoaderDemo() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-gray-200">
      <Loader background="#e5e7eb" color="#000" />
    </div>
  );
}
