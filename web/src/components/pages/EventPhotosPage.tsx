"use client";
import { useSearchParams } from "next/navigation";
import { useAuth } from "../AuthProvider";
import { EventPhotoAlbumViewer } from "../EventPhotoAlbums";
export default function EventPhotosPage() {
  const planRef=useSearchParams().get("id")??"";
  const auth=useAuth();
  return <EventPhotoAlbumViewer key={(auth.session?.user.id??"")+":"+planRef} planRef={planRef}/>;
}
