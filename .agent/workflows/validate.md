---
description: Valida typecheck, tests stateless y build de anami-backend antes de cerrar cualquier tarea
---

Ejecuta siempre este flujo completo con `pnpm` antes de dar por terminada cualquier modificación en `anami-backend`:

// turbo-all
1. Verificar tipado estricto de TypeScript (cero errores y cero `any`):
```bash
pnpm typecheck
```

2. Ejecutar la suite completa de tests stateless (Vitest, sin DB local):
```bash
pnpm test --run
```

3. Verificar que la compilación a `dist/` termine sin errores:
```bash
pnpm build
```

> Nota: `package.json` no define script `lint` actualmente; los tres pasos obligatorios de validación son `typecheck`, `test --run` y `build`.
