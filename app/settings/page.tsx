"use client";
import Link from "next/link";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import BrowsePreferences from "@/components/BrowsePreferences";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
export default function Settings(){
 const {darkMode,toggleTheme}=useLoadLinkTheme();
 return <main data-loadlink-settings="20261021" data-theme={darkMode?"dark":"light"} className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f8f7] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><div className="mx-auto max-w-xl px-5 py-7"><h1 className="text-3xl font-bold tracking-tight">Settings</h1><BrowsePreferences darkMode={darkMode}/><Link href="/account/settings" className="mt-5 block text-sm font-semibold underline underline-offset-4">Account settings</Link></div></main>
}
