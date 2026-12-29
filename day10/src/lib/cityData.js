import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { startMapPainter } from './cityMap.js';
import { createRegion, districtOfLonLat } from './cityRegion.js';
import { createDistricts } from './districts.js';
import { createGround } from './ground.js';
import { createSubway } from './subway.js';

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} (HTTP ${response.status})`);
  return response.json();
}

// 지형과 건물 계산을 별도 스레드에 맡긴다.
function computeCity() {
  const worker = new Worker(new URL('./cityWorker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data));
    worker.onerror = () => reject(new Error('도시를 만드는 프로그램을 시작하지 못함'));
  }).finally(() => worker.terminate());
}

// 점을 함께 쓰는 조각도 있으므로, 실제로 그리는 점만으로 범위를 구한다.
function boundsOf(positions, index) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const vertex of index) {
    for (let axis = 0; axis < 3; axis++) {
      const value = positions[vertex * 3 + axis];
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  const [low, high] = [new Vector3(...min), new Vector3(...max)];
  return new Sphere(low.clone().add(high).multiplyScalar(0.5), low.distanceTo(high) / 2);
}

function createGeometry(position, index, attributes = {}) {
  const geometry = new BufferGeometry().setAttribute('position', position).setIndex(new BufferAttribute(index, 1));
  for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
  geometry.boundingSphere = boundsOf(position.array, index);
  return geometry;
}

async function loadCity() {
  const [{ elevations, terrain, buildings, centers }, paintMap, subwayMap, districtMap, population] = await Promise.all([
    computeCity(),
    startMapPainter(),
    fetchJson('/data/daegu-subway.geojson'),
    fetchJson('/data/daegu-districts.geojson'),
    fetchJson('/data/daegu-population.json'),
  ]);
  const ground = createGround(elevations);
  const region = createRegion(districtMap);
  const { positions, normals, uvs } = terrain.vertices;
  const position = new BufferAttribute(positions, 3);
  const surface = { normal: new BufferAttribute(normals, 3), uv: new BufferAttribute(uvs, 2) };
  const covers = terrain.covers.map((index) => createGeometry(position, index));
  return {
    region,
    heightAt: (x, y) => (region.contains(x, y) ? ground(x, y) : 0), // 대구 밖은 평평한 판이다.
    tiles: terrain.tiles.map(({ index, ...tile }) => ({ ...tile, geometry: createGeometry(position, index, surface) })),
    skirt: new BufferGeometry().setAttribute('position', new BufferAttribute(terrain.skirt, 3)),
    paintMap,
    buildings: buildings.map(({ positions: points, index, ...group }) => ({
      ...group,
      geometry: createGeometry(new BufferAttribute(points, 3), index),
    })),
    districts: createDistricts(region, ground, covers, centers),
    districtOf: (lonLat) => districtOfLonLat(districtMap, lonLat),
    population,
    subway: createSubway(subwayMap, ground, region),
  };
}

let cityPromise = null; // 한 번 만든 도시는 다시 만들지 않는다.

// enabled가 되면 도시 데이터를 불러온다. { city: loadCity()의 결과 | null, error }
export function useCity(enabled) {
  const [state, setState] = useState({ city: null, error: null });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    cityPromise ??= loadCity();
    cityPromise.then(
      (city) => active && setState({ city, error: null }),
      (reason) => {
        cityPromise = null; // 다음에 다시 시도한다.
        if (active) setState({ city: null, error: reason.message });
      },
    );
    return () => {
      active = false;
    };
  }, [enabled]);

  return state;
}
