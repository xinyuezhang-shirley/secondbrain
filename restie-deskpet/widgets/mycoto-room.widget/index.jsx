import { css } from "uebersicht";
import layout from "./lib/layout.generated.js";

// Placement, in points. Übersicht measures `top` from below the menu bar.
const ROOM_WIDTH = 430;
const TOP = 8;
const RIGHT = 24;

// Folder name as Übersicht serves it (widgets/ is the server root).
const ASSETS = "mycoto-room.widget/assets";

const ART_W = layout.canvas.width;
const ART_H = layout.canvas.height;
const SCALE = ROOM_WIDTH / ART_W;
const ROOM_HEIGHT = Math.round(ART_H * SCALE);

// One place to swap art per object (night versions, door_open, mail_slot_empty
// arrive later). Returning null hides the object.
const spriteFile = (sprite) => `${ASSETS}/room/${sprite.file.split("/").pop()}`;

const sprites = [...layout.sprites].sort((a, b) => a.z_index - b.z_index);

export const command = undefined;

export const className = css`
  top: ${TOP}px;
  right: ${RIGHT}px;
  width: ${ROOM_WIDTH}px;
  height: ${ROOM_HEIGHT}px;
  pointer-events: none;
  user-select: none;
`;

const room = css`
  position: relative;
  width: 100%;
  height: 100%;
`;

const piece = css`
  position: absolute;
  display: block;
  image-rendering: auto;
`;

export const render = () => (
  <div className={room}>
    {sprites.map((sprite) => {
      const src = spriteFile(sprite);
      if (!src) return null;
      return (
        <img
          key={sprite.id}
          className={piece}
          src={src}
          alt=""
          draggable={false}
          style={{
            left: sprite.x * SCALE,
            top: sprite.y * SCALE,
            width: sprite.width * SCALE,
            height: sprite.height * SCALE,
            zIndex: sprite.z_index,
          }}
        />
      );
    })}
  </div>
);
