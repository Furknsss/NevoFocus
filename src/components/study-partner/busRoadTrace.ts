import graph from './busRoadPaths.json';
import data from './busData.json';

type XY = [number, number];
type RoadEdge = { to: number; cost: number };
type Visit = [score: number, id: number];
let adjacency: RoadEdge[][] | undefined;

function roadAdjacency() {
  if (adjacency) return adjacency;
  const prepared = graph.nodes.map((): RoadEdge[] => []);
  for (const [a, b] of graph.edges) {
    const p = graph.nodes[a], q = graph.nodes[b];
    const cost = Math.hypot(p[0] - q[0], p[1] - q[1]);
    prepared[a].push({ to: b, cost });
    prepared[b].push({ to: a, cost });
  }
  adjacency = prepared;
  return prepared;
}

function heapPush(queue: Visit[], item: Visit) {
  let i = queue.length;
  queue.push(item);
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (queue[parent][0] <= item[0]) break;
    queue[i] = queue[parent];
    i = parent;
  }
  queue[i] = item;
}

function heapPop(queue: Visit[]): Visit | undefined {
  if (!queue.length) return;
  const first = queue[0], tail = queue.pop()!;
  if (!queue.length) return first;
  let i = 0;
  while (2 * i + 1 < queue.length) {
    let child = 2 * i + 1;
    if (child + 1 < queue.length && queue[child + 1][0] < queue[child][0]) child += 1;
    if (queue[child][0] >= tail[0]) break;
    queue[i] = queue[child];
    i = child;
  }
  queue[i] = tail;
  return first;
}

function provinceCentre(index: number): XY {
  const city = data.cities[index];
  return [24 + (city.lon - 25.5) * 35, 30 + (42.2 - city.lat) * 45];
}

/** Illustrative path through a generalised highway graph, never used for KGM kilometres or time estimation. */
export function roadTrace(fromIndex: number, toIndex: number): XY[] {
  const start = graph.snaps[fromIndex], end = graph.snaps[toIndex];
  if (start === undefined || end === undefined) return [];
  const from = provinceCentre(fromIndex), to = provinceCentre(toIndex);
  if (start === end) return [from, to];
  const roads = roadAdjacency();
  const score = new Float64Array(roads.length).fill(Infinity);
  const parent = new Int32Array(roads.length).fill(-1);
  const queue: Visit[] = [[0, start]];
  score[start] = 0;
  while (queue.length) {
    const [soFar, cur] = heapPop(queue)!;
    if (soFar > score[cur]) continue;
    if (cur === end) break;
    for (const { to: next, cost } of roads[cur]) {
      const newScore = soFar + cost;
      if (newScore >= score[next]) continue;
      score[next] = newScore;
      parent[next] = cur;
      heapPush(queue, [newScore, next]);
    }
  }
  if (parent[end] < 0) return [];
  const path: XY[] = [to];
  for (let v = end; v >= 0; v = parent[v]) {
    const [x, y] = graph.nodes[v];
    path.push([x, y]);
  }
  path.push(from);
  return path.reverse();
}
