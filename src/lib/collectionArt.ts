import note from "../assets/playlist.svg?url";

export const playlistArt = (cover?: string | null) => cover || note;

export const gradients = {
  liked: "from-[#3a12ff] via-[#7a6cf0] to-[#b9f2dd]",
  recent: "from-[#732308] via-[#d86427] to-[#ffde96]",
  local: "from-[#034758] via-[#069e98] to-[#a5f8ca]",
  cached: "from-[#16378e] via-[#4686df] to-[#a7eaff]",
};
