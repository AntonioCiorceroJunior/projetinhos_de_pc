import * as THREE from 'three';
import type { GlobeTheme } from '../types';

export const CAGE_CENTER = new THREE.Vector3(0, 0.36, 0);
export const CAGE_RADIUS = 2.18;
export const BALL_RADIUS = 0.27;

export interface CageRig {
  /** Top-level stationary + animated container to add to the Three.js scene */
  rootGroup: THREE.Group;
  /** Rotating wire/drum assembly centered at CAGE_CENTER (rotates on X in classic_brass) */
  cageGroup: THREE.Group;
  /** Internal mixing paddle container centered at CAGE_CENTER */
  paddleGroup: THREE.Group;
  /** Primary paddle rotator (Z-axis in acrylic_tv / casino_royale) */
  paddlePrimary: THREE.Group;
  /** Counter-rotating secondary paddle rotator (Z-axis in acrylic_tv / casino_royale) */
  paddleSecondary: THREE.Group;
  /** Side crank handle (rotates on X with cageGroup in classic_brass) */
  crankHandle: THREE.Group;
  /** World-space position of the bottom chute entry mouth */
  chuteMouthPos: THREE.Vector3;
  /** Smooth 3D trajectory for the extracted ball rolling down the exit chute */
  chuteCurve: THREE.CatmullRomCurve3;
  /** Foreground spotlight hero presentation position */
  revealPos: THREE.Vector3;
  /** Foreground idle resting tray position */
  restPos: THREE.Vector3;
  /** Switch active visual theme immediately without recreating scene/physics */
  updateTheme(theme: GlobeTheme): void;
  /** Animate subtle emissive/LED shimmer each frame */
  updateEffects(elapsedSec: number, spinIntensity: number): void;
  /** Cleanly dispose all geometries and materials */
  dispose(): void;
}

function createChuteCurve(): THREE.CatmullRomCurve3 {
  const bottomY = CAGE_CENTER.y - CAGE_RADIUS;
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, bottomY + 0.14, 0.32),
      new THREE.Vector3(0, bottomY - 0.18, 0.92),
      new THREE.Vector3(0, bottomY - 0.14, 1.66),
      new THREE.Vector3(0, bottomY + 0.04, 2.34),
    ],
    false,
    'catmullrom',
    0.5
  );
}

function buildOffsetRailCurve(
  baseCurve: THREE.CatmullRomCurve3,
  offsetX: number,
  offsetY: number
): THREE.CatmullRomCurve3 {
  const pts = baseCurve.getPoints(16).map(
    (p) => new THREE.Vector3(p.x + offsetX, p.y + offsetY, p.z)
  );
  return new THREE.CatmullRomCurve3(pts);
}

/**
 * Builds all 3 studio-grade bingo machine themes with PBR materials and exposes
 * unified animated rig references and clean resource disposal.
 */
export function buildBingoCage(initialTheme: GlobeTheme): CageRig {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'BingoCageRoot';

  const cageGroup = new THREE.Group();
  cageGroup.name = 'BingoCageRotator';
  cageGroup.position.copy(CAGE_CENTER);
  rootGroup.add(cageGroup);

  const paddleGroup = new THREE.Group();
  paddleGroup.name = 'BingoPaddleGroup';
  paddleGroup.position.copy(CAGE_CENTER);
  rootGroup.add(paddleGroup);

  const paddlePrimary = new THREE.Group();
  paddlePrimary.name = 'PaddlePrimary';
  paddleGroup.add(paddlePrimary);

  const paddleSecondary = new THREE.Group();
  paddleSecondary.name = 'PaddleSecondary';
  paddleGroup.add(paddleSecondary);

  const crankHandle = new THREE.Group();
  crankHandle.name = 'CrankHandle';
  crankHandle.position.set(CAGE_CENTER.x + CAGE_RADIUS + 0.32, CAGE_CENTER.y, CAGE_CENTER.z);
  rootGroup.add(crankHandle);

  const chuteCurve = createChuteCurve();
  const chuteMouthPos = chuteCurve.getPoint(0);
  const revealPos = new THREE.Vector3(0, 0.14, 4.45);
  const restPos = new THREE.Vector3(0, -0.54, 3.82);

  // Per-theme groups across stationary root, rotating cage, paddles, and crank
  const brassStatic = new THREE.Group();
  const brassCage = new THREE.Group();
  const brassCrank = new THREE.Group();

  const acrylicStatic = new THREE.Group();
  const acrylicPaddleA = new THREE.Group();
  const acrylicPaddleB = new THREE.Group();

  const royaleStatic = new THREE.Group();
  const royaleCageRing = new THREE.Group();
  const royalePaddleA = new THREE.Group();
  const royalePaddleB = new THREE.Group();

  rootGroup.add(brassStatic, acrylicStatic, royaleStatic);
  cageGroup.add(brassCage, royaleCageRing);
  crankHandle.add(brassCrank);
  paddlePrimary.add(acrylicPaddleA, royalePaddleA);
  paddleSecondary.add(acrylicPaddleB, royalePaddleB);

  // Track dynamic emissive materials for animated effects
  const acrylicLedMaterials: THREE.MeshStandardMaterial[] = [];
  const royaleGlowMaterials: THREE.MeshStandardMaterial[] = [];

  // =========================================================================
  // 1. THEME: CLASSIC BRASS (Authentic Brazilian / Casino Brass Wire Cage)
  // =========================================================================
  {
    const brassPolished = new THREE.MeshStandardMaterial({
      color: 0xe6b94c,
      metalness: 0.92,
      roughness: 0.20,
      envMapIntensity: 1.5,
    });
    const brassAged = new THREE.MeshStandardMaterial({
      color: 0xb5862c,
      metalness: 0.88,
      roughness: 0.32,
      envMapIntensity: 1.25,
    });
    const darkSteel = new THREE.MeshStandardMaterial({
      color: 0x2c3038,
      metalness: 0.82,
      roughness: 0.35,
    });
    const rosewood = new THREE.MeshStandardMaterial({
      color: 0x5c2414,
      metalness: 0.08,
      roughness: 0.38,
    });
    const rubberMat = new THREE.MeshStandardMaterial({
      color: 0x15181e,
      metalness: 0.05,
      roughness: 0.90,
    });

    const R = CAGE_RADIUS + 0.04;

    // Equatorial heavy brass ring in YZ plane (perpendicular to X axle)
    const eqRing = new THREE.Mesh(new THREE.TorusGeometry(R, 0.056, 16, 72), brassPolished);
    eqRing.rotation.y = Math.PI / 2;
    eqRing.castShadow = true;
    brassCage.add(eqRing);

    // Parallel latitude brass rings along X axis
    const latOffsets = [-0.62, 0.62, -1.24, 1.24, -1.72, 1.72];
    for (const xOff of latOffsets) {
      const ringRadius = Math.sqrt(Math.max(0.1, R * R - xOff * xOff));
      const thickness = Math.abs(xOff) > 1.5 ? 0.036 : 0.026;
      const latRing = new THREE.Mesh(
        new THREE.TorusGeometry(ringRadius, thickness, 12, 56),
        brassPolished
      );
      latRing.rotation.y = Math.PI / 2;
      latRing.position.x = xOff;
      latRing.castShadow = true;
      brassCage.add(latRing);
    }

    // 12 Meridian brass wire ribs running pole-to-pole along X axis
    const meridianCount = 12;
    const meridianCurvePoints: THREE.Vector3[] = [];
    for (let s = 0; s <= 24; s++) {
      const t = (s / 24) * Math.PI; // 0 -> PI from +X pole to -X pole
      meridianCurvePoints.push(new THREE.Vector3(Math.cos(t) * R, Math.sin(t) * R, 0));
    }
    const meridianGeom = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(meridianCurvePoints),
      28,
      0.022,
      8,
      false
    );
    for (let i = 0; i < meridianCount; i++) {
      const rib = new THREE.Mesh(meridianGeom, i % 3 === 0 ? brassPolished : brassAged);
      rib.rotation.x = (i / meridianCount) * Math.PI * 2;
      rib.castShadow = true;
      brassCage.add(rib);
    }

    // Left & right ornate brass hub caps on the axle
    const hubGeom = new THREE.CylinderGeometry(0.28, 0.36, 0.18, 24);
    hubGeom.rotateZ(Math.PI / 2);
    for (const sign of [-1, 1]) {
      const hub = new THREE.Mesh(hubGeom, brassPolished);
      hub.position.x = sign * (R + 0.02);
      brassCage.add(hub);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.03, 12, 24),
        brassAged
      );
      collar.rotation.y = Math.PI / 2;
      collar.position.x = sign * (R - 0.04);
      brassCage.add(collar);
    }

    // Central horizontal steel/brass axle running through hubs
    const axle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.062, (R + 0.34) * 2, 16),
      darkSteel
    );
    axle.rotation.z = Math.PI / 2;
    brassCage.add(axle);

    // Internal brass lifting scoop baffles (2 opposite large scoops + 2 inner ribs)
    // Positioned to match the physics kinematic baffles!
    const scoopBarGeom = new THREE.BoxGeometry(R * 1.15, 0.08, 0.36);
    for (const angle of [0, Math.PI]) {
      const scoop = new THREE.Mesh(scoopBarGeom, brassPolished);
      const rad = CAGE_RADIUS * 0.62;
      scoop.position.set(0, Math.sin(angle) * rad, Math.cos(angle) * rad);
      scoop.rotation.x = -angle + 0.35;
      brassCage.add(scoop);
    }
    const innerRibGeom = new THREE.BoxGeometry(R * 0.86, 0.065, 0.24);
    for (const angle of [Math.PI / 2, (3 * Math.PI) / 2]) {
      const rib = new THREE.Mesh(innerRibGeom, brassAged);
      const rad = CAGE_RADIUS * 0.42;
      rib.position.set(0, Math.sin(angle) * rad, Math.cos(angle) * rad);
      rib.rotation.x = -angle - 0.25;
      brassCage.add(rib);
    }

    // Side Crank Handle (mounted inside brassCrank at x = +R + 0.32)
    const crankArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.14, 0.28, 0.04),
      new THREE.Vector3(0.18, 0.72, 0.06),
      new THREE.Vector3(0.28, 0.92, 0.02),
    ]);
    const crankArm = new THREE.Mesh(
      new THREE.TubeGeometry(crankArmCurve, 20, 0.048, 12, false),
      brassPolished
    );
    crankArm.castShadow = true;
    brassCrank.add(crankArm);

    const crankBoss = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.16, 18),
      brassAged
    );
    crankBoss.rotation.z = Math.PI / 2;
    brassCrank.add(crankBoss);

    // Turned rosewood handle grip extending along +X
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.095, 0.48, 18),
      rosewood
    );
    grip.rotation.z = Math.PI / 2;
    grip.position.set(0.52, 0.92, 0.02);
    grip.castShadow = true;
    brassCrank.add(grip);

    const gripCap = new THREE.Mesh(new THREE.SphereGeometry(0.086, 16, 12), brassPolished);
    gripCap.position.set(0.76, 0.92, 0.02);
    brassCrank.add(gripCap);

    // Ornate A-Frame Stand Legs + Rubber Feet (stationary)
    const standX = CAGE_RADIUS + 0.24;
    const baseY = -2.26;
    for (const sign of [-1, 1]) {
      const sx = sign * standX;

      // Bearing housing around axle
      const bearing = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.055, 12, 20),
        brassPolished
      );
      bearing.rotation.y = Math.PI / 2;
      bearing.position.set(sx, CAGE_CENTER.y, 0);
      brassStatic.add(bearing);

      // Front and rear sweeping A-frame legs
      for (const zSign of [-1, 1]) {
        const legCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx, CAGE_CENTER.y - 0.12, 0),
          new THREE.Vector3(sx + sign * 0.12, CAGE_CENTER.y - 1.25, zSign * 0.58),
          new THREE.Vector3(sx + sign * 0.18, baseY + 0.12, zSign * 1.18),
        ]);
        const leg = new THREE.Mesh(
          new THREE.TubeGeometry(legCurve, 20, 0.058, 12, false),
          brassAged
        );
        leg.castShadow = true;
        brassStatic.add(leg);

        // Non-slip dark rubber foot pad
        const foot = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.17, 0.12, 18),
          rubberMat
        );
        foot.position.set(sx + sign * 0.18, baseY + 0.04, zSign * 1.18);
        foot.receiveShadow = true;
        brassStatic.add(foot);

        const footCollar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.13, 0.08, 16),
          brassPolished
        );
        footCollar.position.set(sx + sign * 0.18, baseY + 0.12, zSign * 1.18);
        brassStatic.add(footCollar);
      }

      // Side base runner connecting front & rear foot on each side
      const sideBar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 2.36, 12),
        brassPolished
      );
      sideBar.rotation.x = Math.PI / 2;
      sideBar.position.set(sx + sign * 0.18, baseY + 0.14, 0);
      brassStatic.add(sideBar);
    }

    // Rear cross-tie bar stabilizing left & right stands
    const rearTie = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, (standX + 0.18) * 2, 14),
      brassAged
    );
    rearTie.rotation.z = Math.PI / 2;
    rearTie.position.set(0, baseY + 0.14, -1.18);
    brassStatic.add(rearTie);

    // Curved Brass Exit Chute & Front Collector Tray
    for (const railSide of [-1, 1]) {
      const railCurve = buildOffsetRailCurve(chuteCurve, railSide * 0.19, -0.17);
      const rail = new THREE.Mesh(
        new THREE.TubeGeometry(railCurve, 26, 0.034, 10, false),
        brassPolished
      );
      rail.castShadow = true;
      brassStatic.add(rail);
    }
    // Curved front ball-stop bumper at end of brass chute
    const endPt = chuteCurve.getPoint(1);
    const stopLoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.20, 0.032, 10, 24, Math.PI),
      brassPolished
    );
    stopLoop.position.set(endPt.x, endPt.y - 0.04, endPt.z + 0.14);
    stopLoop.rotation.z = Math.PI;
    brassStatic.add(stopLoop);

    // Brass support strut holding the exit tray
    const trayStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.048, 0.56, 12),
      brassAged
    );
    trayStrut.position.set(0, baseY + 0.28, endPt.z - 0.22);
    brassStatic.add(trayStrut);
  }

  // =========================================================================
  // 2. THEME: ACRYLIC TV (Modern Broadcast TV Lottery Machine)
  // =========================================================================
  {
    const brushedSteel = new THREE.MeshStandardMaterial({
      color: 0xd0d8e4,
      metalness: 0.90,
      roughness: 0.24,
      envMapIntensity: 1.5,
    });
    const darkTitanium = new THREE.MeshStandardMaterial({
      color: 0x1e2633,
      metalness: 0.78,
      roughness: 0.32,
      envMapIntensity: 1.2,
    });
    const chromePolished = new THREE.MeshStandardMaterial({
      color: 0xf4f8ff,
      metalness: 0.96,
      roughness: 0.10,
      envMapIntensity: 1.8,
    });
    const acrylicGlass = new THREE.MeshPhysicalMaterial({
      color: 0xe6f4ff,
      metalness: 0.04,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      envMapIntensity: 2.4,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const ledRingMat = new THREE.MeshStandardMaterial({
      color: 0xd8f8ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.1,
    });
    acrylicLedMaterials.push(ledRingMat);

    const R = CAGE_RADIUS + 0.05;

    // Crystal-clear acrylic sphere dome
    const glassSphere = new THREE.Mesh(
      new THREE.SphereGeometry(R, 48, 36),
      acrylicGlass
    );
    glassSphere.position.copy(CAGE_CENTER);
    glassSphere.renderOrder = 3;
    acrylicStatic.add(glassSphere);

    // Subtle crisp chrome equatorial seam & meridian reinforcement rings
    const seamRing = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.015, 0.022, 12, 72),
      chromePolished
    );
    seamRing.position.copy(CAGE_CENTER);
    acrylicStatic.add(seamRing);

    // Top chrome air-vent / loading crown cap
    const topCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.72, 0.16, 32),
      brushedSteel
    );
    topCap.position.set(0, CAGE_CENTER.y + R - 0.02, 0);
    acrylicStatic.add(topCap);

    const topLed = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.028, 12, 36),
      ledRingMat
    );
    topLed.rotation.x = Math.PI / 2;
    topLed.position.set(0, CAGE_CENTER.y + R - 0.08, 0);
    acrylicStatic.add(topLed);

    // Brushed-steel broadcast studio pedestal base
    const baseY = -2.30;
    const collarY = CAGE_CENTER.y - R + 0.12;

    const neckCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.12, 1.38, 0.42, 40),
      brushedSteel
    );
    neckCollar.position.set(0, collarY - 0.18, 0);
    neckCollar.receiveShadow = true;
    acrylicStatic.add(neckCollar);

    // Main LED ring light encircling the sphere base collar
    const baseLedRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.048, 16, 64),
      ledRingMat
    );
    baseLedRing.rotation.x = Math.PI / 2;
    baseLedRing.position.set(0, collarY + 0.02, 0);
    acrylicStatic.add(baseLedRing);

    const plinthBody = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.88, 0.34, 48),
      darkTitanium
    );
    plinthBody.position.set(0, baseY + 0.22, 0);
    plinthBody.receiveShadow = true;
    acrylicStatic.add(plinthBody);

    const plinthFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(1.94, 2.02, 0.12, 48),
      brushedSteel
    );
    plinthFoot.position.set(0, baseY + 0.05, 0);
    plinthFoot.receiveShadow = true;
    acrylicStatic.add(plinthFoot);

    const lowerLedAccent = new THREE.Mesh(
      new THREE.TorusGeometry(1.91, 0.022, 10, 64),
      ledRingMat
    );
    lowerLedAccent.rotation.x = Math.PI / 2;
    lowerLedAccent.position.set(0, baseY + 0.12, 0);
    acrylicStatic.add(lowerLedAccent);

    // Rear central motor hub boss inside the acrylic dome
    const motorHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.65, 24),
      darkTitanium
    );
    motorHub.rotation.x = Math.PI / 2;
    motorHub.position.set(0, CAGE_CENTER.y, -R + 0.32);
    acrylicStatic.add(motorHub);

    // Dual counter-rotating internal brushed-chrome mixing paddles (Z-axis)
    const hubCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.22, 20),
      chromePolished
    );
    hubCap.rotation.x = Math.PI / 2;
    acrylicPaddleA.add(hubCap);

    // Outer swept mixing blades (paddlePrimary)
    const outerArmGeom = new THREE.BoxGeometry(0.11, CAGE_RADIUS * 1.48, 0.12);
    const outerArm = new THREE.Mesh(outerArmGeom, chromePolished);
    outerArm.position.z = -0.18;
    acrylicPaddleA.add(outerArm);

    const outerScoopGeom = new THREE.BoxGeometry(0.18, 0.56, 0.44);
    for (const sign of [-1, 1]) {
      const scoop = new THREE.Mesh(outerScoopGeom, brushedSteel);
      scoop.position.set(0, sign * CAGE_RADIUS * 0.62, 0.04);
      scoop.rotation.z = sign * 0.26;
      acrylicPaddleA.add(scoop);
    }

    // Inner counter-rotating mixing fins (paddleSecondary)
    const innerArmGeom = new THREE.BoxGeometry(CAGE_RADIUS * 0.92, 0.09, 0.10);
    const innerArm = new THREE.Mesh(innerArmGeom, brushedSteel);
    innerArm.position.z = 0.06;
    acrylicPaddleB.add(innerArm);

    const innerFinGeom = new THREE.BoxGeometry(0.36, 0.14, 0.36);
    for (const sign of [-1, 1]) {
      const fin = new THREE.Mesh(innerFinGeom, chromePolished);
      fin.position.set(sign * CAGE_RADIUS * 0.38, 0, 0.12);
      fin.rotation.z = -sign * 0.32;
      acrylicPaddleB.add(fin);
    }

    // Curved transparent acrylic & chrome exit delivery tube
    const exitTube = new THREE.Mesh(
      new THREE.TubeGeometry(chuteCurve, 32, 0.34, 20, false),
      acrylicGlass
    );
    exitTube.renderOrder = 3;
    acrylicStatic.add(exitTube);

    // Chrome collar rings along the exit tube
    for (const u of [0.06, 0.52, 0.96]) {
      const pt = chuteCurve.getPoint(u);
      const tan = chuteCurve.getTangent(u);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.355, 0.028, 12, 28),
        chromePolished
      );
      ring.position.copy(pt);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      acrylicStatic.add(ring);
    }

    // Brushed-steel cradle stand under the exit lip
    const exitEnd = chuteCurve.getPoint(1);
    const cradleBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.44, 0.20, 24),
      darkTitanium
    );
    cradleBase.position.set(exitEnd.x, baseY + 0.14, exitEnd.z - 0.10);
    acrylicStatic.add(cradleBase);
  }

  // =========================================================================
  // 3. THEME: CASINO ROYALE (Obsidian-Chrome & Neon-Gold Luxury Machine)
  // =========================================================================
  {
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x11131a,
      metalness: 0.85,
      roughness: 0.18,
      envMapIntensity: 1.6,
    });
    const champagneGold = new THREE.MeshStandardMaterial({
      color: 0xf4c95d,
      metalness: 0.95,
      roughness: 0.16,
      envMapIntensity: 1.85,
    });
    const neonGoldMat = new THREE.MeshStandardMaterial({
      color: 0xffe49e,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.4,
      roughness: 0.15,
      metalness: 0.2,
    });
    royaleGlowMaterials.push(neonGoldMat);

    const velvetCrimson = new THREE.MeshStandardMaterial({
      color: 0x7a0c1e,
      metalness: 0.04,
      roughness: 0.88,
    });
    const smokedCrystal = new THREE.MeshPhysicalMaterial({
      color: 0xfff3d6,
      metalness: 0.06,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.3,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const R = CAGE_RADIUS + 0.06;

    // Smoked crystal enclosure dome
    const crystalSphere = new THREE.Mesh(
      new THREE.SphereGeometry(R, 48, 36),
      smokedCrystal
    );
    crystalSphere.position.copy(CAGE_CENTER);
    crystalSphere.renderOrder = 3;
    royaleStatic.add(crystalSphere);

    // Dramatic outer obsidian-chrome architectural gimbal frame with neon-gold inlays
    const outerGimbal = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.12, 0.085, 16, 72),
      obsidianMat
    );
    outerGimbal.position.copy(CAGE_CENTER);
    royaleStatic.add(outerGimbal);

    const neonRimFront = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.12, 0.026, 12, 72),
      neonGoldMat
    );
    neonRimFront.position.set(CAGE_CENTER.x, CAGE_CENTER.y, CAGE_CENTER.z + 0.075);
    royaleStatic.add(neonRimFront);

    const neonRimBack = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.14, 0.032, 12, 72),
      neonGoldMat
    );
    neonRimBack.position.set(CAGE_CENTER.x, CAGE_CENTER.y, CAGE_CENTER.z - 0.10);
    royaleStatic.add(neonRimBack);

    // Subtle slow-rotating champagne-gold filigree equatorial ring inside royaleCageRing
    const filigreeRing = new THREE.Mesh(
      new THREE.TorusGeometry(R + 0.02, 0.024, 12, 64),
      champagneGold
    );
    filigreeRing.rotation.x = Math.PI / 2;
    royaleCageRing.add(filigreeRing);

    // Crown finial on top of the obsidian gimbal
    const crownBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.62, 0.18, 8),
      obsidianMat
    );
    crownBase.position.set(0, CAGE_CENTER.y + R + 0.12, 0);
    royaleStatic.add(crownBase);

    const crownGoldRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.032, 12, 32),
      champagneGold
    );
    crownGoldRing.rotation.x = Math.PI / 2;
    crownGoldRing.position.set(0, CAGE_CENTER.y + R + 0.20, 0);
    royaleStatic.add(crownGoldRing);

    // Luxury multi-tier obsidian & neon-gold pedestal
    const baseY = -2.30;
    const collarY = CAGE_CENTER.y - R + 0.04;

    const royaleNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.34, 0.38, 12),
      obsidianMat
    );
    royaleNeck.position.set(0, collarY - 0.16, 0);
    royaleStatic.add(royaleNeck);

    const neckGoldNeon = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.038, 14, 64),
      neonGoldMat
    );
    neckGoldNeon.rotation.x = Math.PI / 2;
    neckGoldNeon.position.set(0, collarY + 0.03, 0);
    royaleStatic.add(neckGoldNeon);

    const royalePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.48, 1.92, 0.34, 16),
      obsidianMat
    );
    royalePlinth.position.set(0, baseY + 0.22, 0);
    royalePlinth.receiveShadow = true;
    royaleStatic.add(royalePlinth);

    const plinthGoldTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.035, 12, 48),
      champagneGold
    );
    plinthGoldTrim.rotation.x = Math.PI / 2;
    plinthGoldTrim.position.set(0, baseY + 0.34, 0);
    royaleStatic.add(plinthGoldTrim);

    const plinthNeonBase = new THREE.Mesh(
      new THREE.TorusGeometry(1.94, 0.025, 10, 64),
      neonGoldMat
    );
    plinthNeonBase.rotation.x = Math.PI / 2;
    plinthNeonBase.position.set(0, baseY + 0.06, 0);
    royaleStatic.add(plinthNeonBase);

    // Luxury gold & obsidian internal turbine paddles (Z-axis counter-rotating)
    const centerEmblem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.24, 0.22, 16),
      champagneGold
    );
    centerEmblem.rotation.x = Math.PI / 2;
    royalePaddleA.add(centerEmblem);

    const goldBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, CAGE_RADIUS * 1.48, 0.11),
      champagneGold
    );
    goldBar.position.z = -0.18;
    royalePaddleA.add(goldBar);

    const goldScoopGeom = new THREE.BoxGeometry(0.18, 0.56, 0.42);
    for (const sign of [-1, 1]) {
      const scoop = new THREE.Mesh(goldScoopGeom, obsidianMat);
      scoop.position.set(0, sign * CAGE_RADIUS * 0.62, 0.04);
      scoop.rotation.z = sign * 0.28;
      royalePaddleA.add(scoop);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, 0.58, 0.06),
        champagneGold
      );
      trim.position.set(0, sign * CAGE_RADIUS * 0.62, 0.26);
      trim.rotation.z = sign * 0.28;
      royalePaddleA.add(trim);
    }

    const innerGoldArm = new THREE.Mesh(
      new THREE.BoxGeometry(CAGE_RADIUS * 0.92, 0.09, 0.09),
      obsidianMat
    );
    innerGoldArm.position.z = 0.06;
    royalePaddleB.add(innerGoldArm);

    for (const sign of [-1, 1]) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.14, 0.34),
        champagneGold
      );
      fin.position.set(sign * CAGE_RADIUS * 0.38, 0, 0.12);
      fin.rotation.z = -sign * 0.32;
      royalePaddleB.add(fin);
    }

    // Velvet-crimson & brushed-gold exit chute & presentation pedestal
    for (const railSide of [-1, 1]) {
      const railCurve = buildOffsetRailCurve(chuteCurve, railSide * 0.19, -0.17);
      const rail = new THREE.Mesh(
        new THREE.TubeGeometry(railCurve, 26, 0.036, 10, false),
        champagneGold
      );
      royaleStatic.add(rail);
    }

    // Velvet cushion bed at the end of the exit chute
    const endPt = chuteCurve.getPoint(1);
    const velvetPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.46, 0.18, 24),
      obsidianMat
    );
    velvetPedestal.position.set(endPt.x, endPt.y - 0.36, endPt.z - 0.06);
    royaleStatic.add(velvetPedestal);

    const velvetPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.08, 24),
      velvetCrimson
    );
    velvetPad.position.set(endPt.x, endPt.y - 0.25, endPt.z - 0.06);
    royaleStatic.add(velvetPad);

    const velvetRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.35, 0.032, 12, 32),
      champagneGold
    );
    velvetRim.rotation.x = Math.PI / 2;
    velvetRim.position.set(endPt.x, endPt.y - 0.24, endPt.z - 0.06);
    royaleStatic.add(velvetRim);
  }

  // Theme visibility switcher
  let activeTheme: GlobeTheme = initialTheme;

  function updateTheme(theme: GlobeTheme): void {
    activeTheme = theme;

    const isBrass = theme === 'classic_brass';
    const isAcrylic = theme === 'acrylic_tv';
    const isRoyale = theme === 'casino_royale';

    brassStatic.visible = isBrass;
    brassCage.visible = isBrass;
    brassCrank.visible = isBrass;

    acrylicStatic.visible = isAcrylic;
    acrylicPaddleA.visible = isAcrylic;
    acrylicPaddleB.visible = isAcrylic;

    royaleStatic.visible = isRoyale;
    royaleCageRing.visible = isRoyale;
    royalePaddleA.visible = isRoyale;
    royalePaddleB.visible = isRoyale;

    // Reset cage rotation when switching to stationary-shell themes
    if (!isBrass) {
      cageGroup.rotation.set(0, 0, 0);
      crankHandle.rotation.set(0, 0, 0);
    }
  }

  function updateEffects(elapsedSec: number, spinIntensity: number): void {
    if (activeTheme === 'acrylic_tv') {
      const pulse = 1.9 + spinIntensity * 1.8 + Math.sin(elapsedSec * 3.5) * 0.25;
      for (const mat of acrylicLedMaterials) {
        mat.emissiveIntensity = pulse;
      }
    } else if (activeTheme === 'casino_royale') {
      const pulse = 2.0 + spinIntensity * 2.2 + Math.sin(elapsedSec * 4.2) * 0.35;
      for (const mat of royaleGlowMaterials) {
        mat.emissiveIntensity = pulse;
      }
      royaleCageRing.rotation.y = elapsedSec * (0.25 + spinIntensity * 1.4);
    }
  }

  function dispose(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();

    rootGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            m.dispose();
            disposedMats.add(m);
          }
        }
      }
    });
  }

  updateTheme(initialTheme);

  return {
    rootGroup,
    cageGroup,
    paddleGroup,
    paddlePrimary,
    paddleSecondary,
    crankHandle,
    chuteMouthPos,
    chuteCurve,
    revealPos,
    restPos,
    updateTheme,
    updateEffects,
    dispose,
  };
}
