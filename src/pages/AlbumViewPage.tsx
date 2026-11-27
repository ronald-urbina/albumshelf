import styled from "styled-components";
import { LibraryCoverflow } from "../components/LibraryCoverflow";

// Fills App's route area (which runs under the header and player here), so
// the coverflow's own height: 100% is bounded by the screen. A size
// container so the coverflow can cap cover size by that height (cqh), not
// just the width — see AlbumGrid's --album-size.
const Page = styled.div`
  height: 100%;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  container-type: size;
`;

// The user's library, or the demo when nobody is logged in (useLibrary).
export function AlbumViewPage() {
  return (
    <Page>
      <LibraryCoverflow />
    </Page>
  );
}
