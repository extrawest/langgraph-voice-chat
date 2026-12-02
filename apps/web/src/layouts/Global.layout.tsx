import { Outlet } from "react-router";
import { ModeToggle } from "../components/ui/mode-toggle";

export default function GlobalLayout() {
  return (
    <>
    <header className="fixed top-0 right-0 bg-red-500 h-14 flex items-center justify-end px-2">
      <ModeToggle />
    </header>
    <Outlet/>
    </>
  )
}
