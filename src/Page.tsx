import { AdminPage } from "./pages/Admin";
import { ArtistPage, ArtistReleasePage } from "./pages/Artist";
import { ArtistStudio } from "./pages/ArtistStudio";
import { Home } from "./pages/Home";
import { Search } from "./pages/Search";
import { Library } from "./pages/Library";
import { Radio } from "./pages/Radio";
import { Discover } from "./pages/Discover";
import { Settings } from "./pages/Settings";
import { Profile } from "./pages/Profile";
import { UserPage } from "./pages/User";
import { Party } from "./pages/Party";
import { CachedPage, LikedPage, LocalAlbumPage, LocalPage, PlaylistPage, RecentPage, RemoteItemPage, MixPage } from "./pages/Collection";
import type { Route } from "./lib/settings";

export function Page({ route }: { route: Route }) {
  switch (route.page) {
    case "item":
      return <RemoteItemPage id={route.id} initial={route.ref} />;
    case "album":
      return <LocalAlbumPage id={route.id} />;
    case "playlist":
      return <PlaylistPage id={route.id} />;
    case "mix":
      return <MixPage id={route.id} />;
    case "user":
      return <UserPage handle={route.id} />;
    case "search":
      return <Search />;
    case "party":
      return <Party />;
    case "library":
      return <Library />;
    case "liked":
      return <LikedPage />;
    case "recent":
      return <RecentPage />;
    case "cached":
      return <CachedPage />;
    case "local":
      return <LocalPage />;
    case "discover":
      return <Discover />;
    case "radio":
      return <Radio />;
    case "settings":
      return <Settings />;
    case "profile":
      return <Profile />;
    case "admin":
      return <AdminPage />;
    case "artist-studio":
      return <ArtistStudio />;
    case "artist":
      return <ArtistPage handle={route.id} />;
    case "artist-release":
      return <ArtistReleasePage id={route.id} />;
    default:
      return <Home />;
  }
}
