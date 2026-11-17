import { notFound } from "next/navigation";
import CommentPlayground from "./playground";

export default function CommentPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <CommentPlayground />;
}
