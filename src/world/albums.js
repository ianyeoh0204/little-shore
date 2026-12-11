// Monthly photo albums on the bookshelf (the eye-level row is kept free for them). The newest one or two
// stand face-out showing their cover photo and month; older ones stand spine-out with the month on the
// spine. Each album is its own small mesh so it can be tapped (world.pickAlbum) and gently lifted on hover.
// Hut-local coordinates (the room's root), y up from the floor.
import * as THREE from 'three';
import { interior } from './materials.js';
import { fabricTexture } from './textures.js';

const W = 0.26, H = 0.3, T = 0.046; // album size (face width, height, thickness)
const CLOTH = ['#e9a48c', '#8ccfc6', '#f2cd7a', '#a9c8e8', '#d9b2d6', '#b9d89a', '#f3b8a4', '#9fd3e0', '#e8c49a', '#c7b8ec', '#f0a8b8', '#a8dcc0'];
const SERIF = '"IBM Plex Serif", "Iowan Old Style", Georgia, serif';

function clothBase(g, w, h, col) {
  g.fillStyle = col; g.fillRect(0, 0, w, h);
  // linen weave
  for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(0,0,0,${0.02 + Math.random() * 0.04})`; g.fillRect(x, 0, 1, h); }
}

function coverTexture(album, colIdx) {
  const c = document.createElement('canvas');
  c.width = 288; c.height = 324; // W:H
  const g = c.getContext('2d');
  clothBase(g, c.width, c.height, CLOTH[colIdx % CLOTH.length]);
  // a bound edge on the spine side
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, 16, c.height);
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(16, 0, 3, c.height);
  // the cover photo, as a little polaroid tipped in
  const px = 52, py = 34, ps = 196;
  g.save(); g.translate(px + ps / 2, py + ps / 2); g.rotate(-0.03);
  g.fillStyle = 'rgba(40,20,10,.25)'; g.fillRect(-ps / 2 - 8 + 4, -ps / 2 - 8 + 6, ps + 16, ps + 40);
  g.fillStyle = '#fbf7ee'; g.fillRect(-ps / 2 - 8, -ps / 2 - 8, ps + 16, ps + 40);
  if (album.cover) g.drawImage(album.cover, -ps / 2, -ps / 2, ps, ps);
  g.restore();
  // label: the month in an italic serif on a cream band
  g.fillStyle = 'rgba(251,246,234,.92)'; g.fillRect(40, 266, 220, 40);
  g.fillStyle = '#4a3428'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `italic 400 27px ${SERIF}`;
  g.fillText(album.name, 150, 287);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function spineTexture(album, colIdx) {
  const c = document.createElement('canvas');
  c.width = 48; c.height = 324;
  const g = c.getContext('2d');
  clothBase(g, c.width, c.height, CLOTH[colIdx % CLOTH.length]);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 22, c.width, 3); g.fillRect(0, c.height - 25, c.width, 3);
  g.save(); g.translate(c.width / 2, c.height / 2); g.rotate(-Math.PI / 2);
  g.fillStyle = '#3e2c22'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `italic 400 24px ${SERIF}`;
  g.fillText(`${album.name} ’${String(album.year).slice(2)}`, 0, 1);
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// row: { x0, x1, y, z0, z1 } — the free part of a shelf (z0 = back, z1 = front edge)
export function createAlbumShelf(row) {
  const group = new THREE.Group();
  group.name = 'albums';
  const mat = (o) => interior(new THREE.MeshStandardMaterial(o));
  const pages = mat({ map: fabricTexture('albumPages', [246, 240, 226], 0.05), roughness: 0.9 });
  // a fixed pool of materials (so they always carry the room environment); textures swap per album
  const POOL = 10;
  const blank = new THREE.DataTexture(new Uint8Array([230, 220, 200, 255]), 1, 1);
  blank.colorSpace = THREE.SRGBColorSpace;
  blank.needsUpdate = true;
  const pool = Array.from({ length: POOL }, () => ({ cover: mat({ map: blank, roughness: 0.85 }), spine: mat({ map: blank, roughness: 0.9 }) }));
  const geo = new THREE.BoxGeometry(W, H, T);
  let items = [], textures = [];
  let hovered = null;

  // When there are no albums yet: a couple of books lying down and a shell, so the row never looks bare.
  const placeholder = new THREE.Group();
  {
    const cols = [0xe8c49a, 0x8ccfc6, 0xf3b8a4];
    let y = row.y;
    cols.forEach((c, i) => {
      const h = 0.03 + i * 0.006;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.22 - i * 0.02, h, 0.17), mat({ color: c, roughness: 0.8 }));
      b.position.set(row.x0 + 0.2, y + h / 2, (row.z0 + row.z1) / 2 + 0.01);
      b.rotation.y = 0.1 - i * 0.12;
      b.castShadow = b.receiveShadow = true;
      placeholder.add(b);
      y += h;
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.2, 0.6, 1), mat({ color: 0xf6dcc8, roughness: 0.4 }));
    shell.position.set(row.x0 + 0.48, row.y, (row.z0 + row.z1) / 2 + 0.03);
    placeholder.add(shell);
  }
  group.add(placeholder);

  function clear() {
    for (const it of items) group.remove(it);
    for (const t of textures) t.dispose();
    items = []; textures = []; hovered = null;
  }

  // albums: newest first [{ key, name, year, cover (image/canvas), count }]
  function setAlbums(albums) {
    clear();
    const list = albums.slice(0, POOL);
    placeholder.visible = list.length === 0;
    const faceN = Math.min(2, list.length);
    const zc = (row.z0 + row.z1) / 2;
    // spine-out (older) from the left, face-out (newest) on the right of the free space
    let x = row.x0 + 0.02;
    const spines = list.slice(faceN).reverse(); // oldest at the far left
    const faces = list.slice(0, faceN).reverse();
    const ordered = [...spines.map((a) => [a, false]), ...faces.map((a) => [a, true])];
    ordered.forEach(([a, face], i) => {
      const idx = list.indexOf(a);
      const ci = (a.year * 12 + parseInt(a.key.slice(5), 10)) % CLOTH.length;
      const P = pool[idx];
      const ct = coverTexture(a, ci), st = spineTexture(a, ci);
      textures.push(ct, st);
      P.cover.map = ct; P.spine.map = st;
      P.cover.emissive.setRGB(0, 0, 0); P.spine.emissive.setRGB(0, 0, 0);
      // box faces: +x pages, -x spine, +y pages, -y pages, +z cover, -z back
      const m = new THREE.Mesh(geo, [pages, P.spine, pages, pages, P.cover, P.spine]);
      m.castShadow = m.receiveShadow = true;
      m.userData.albumKey = a.key;
      m.userData.mats = P;
      const holder = new THREE.Group();
      if (face) {
        const lean = 0.13;
        holder.position.set(x + W / 2, row.y, row.z0 + 0.075);
        holder.rotation.x = -lean;
        m.position.set(0, H / 2, 0);
        x += W + 0.03;
      } else {
        holder.position.set(x + T / 2, row.y, zc - 0.01);
        holder.rotation.y = Math.PI / 2;
        m.position.set(0, H / 2, 0);
        x += T + 0.004;
        if (i === spines.length - 1) x += 0.03;
      }
      holder.add(m);
      holder.userData.base = holder.position.clone();
      group.add(holder);
      items.push(holder);
    });
  }

  const ray = new THREE.Raycaster();
  return {
    group,
    setAlbums,
    // the holder (a Group with the album mesh as its child) for an album key, or null
    holderFor(key) { return items.find((it) => it.children[0]?.userData.albumKey === key) ?? null; },
    // ray: a THREE.Ray in world space → album key or null (within reach)
    pick(worldRay, maxDist = 4.5) {
      if (!items.length) return null;
      ray.ray.copy(worldRay);
      ray.far = maxDist;
      const hit = ray.intersectObjects(items, true)[0];
      return hit ? hit.object.userData.albumKey ?? null : null;
    },
    hover(key) {
      if (hovered === key) return;
      hovered = key;
      for (const it of items) {
        const m = it.children[0];
        const on = m.userData.albumKey === key;
        m.userData.mats.cover.emissive.setRGB(on ? 0.08 : 0, on ? 0.06 : 0, on ? 0.04 : 0);
        m.userData.mats.spine.emissive.setRGB(on ? 0.08 : 0, on ? 0.06 : 0, on ? 0.04 : 0);
        it.position.copy(it.userData.base);
        if (on) it.position.z += 0.025;
      }
    },
  };
}
