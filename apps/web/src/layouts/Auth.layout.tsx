import { Outlet } from "react-router";

export default function AuthLayout() {
  return <main className="grid grid-cols-2"><div className="bg-amber-600"></div><Outlet/></main>
}
