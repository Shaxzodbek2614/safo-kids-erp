import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/session";
import { TelegramEntry } from "./entry";

export const metadata = { title: "Telegram orqali kirish" };

/** The bot's "Tizimni ochish" button lands here. */
export default async function Page() {
  if (await currentUser()) redirect("/");
  return <TelegramEntry />;
}
