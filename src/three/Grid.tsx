import { Grid as DreiGrid } from '@react-three/drei'

export function Grid() {
  return (
    <DreiGrid
      position={[0, 0, 0]}
      args={[40, 40]}
      cellSize={0.65}
      cellThickness={0.4}
      cellColor="#0c1b30"
      sectionSize={3.25}
      sectionThickness={1.1}
      sectionColor="#7f93d6"
      fadeDistance={160}
      fadeStrength={1.2}
      infiniteGrid
    />
  )
}
