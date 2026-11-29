import type { PlopTypes } from '@turbo/gen';

// Plantilla mínima de «módulo»: contrato + caso de uso + controlador + carpeta de pruebas.
export default function generator(plop: PlopTypes.NodePlopAPI): void {
  plop.setGenerator('modulo', {
    description: 'Módulo: contrato, caso de uso, controlador y pruebas',
    prompts: [
      { type: 'input', name: 'nombre', message: 'Nombre del módulo (minúsculas, sin espacios):' },
    ],
    actions: [
      {
        type: 'add',
        path: '{{ turbo.paths.root }}/packages/contracts/src/{{ nombre }}/contrato.ts',
        templateFile: 'templates/contrato.ts.hbs',
      },
      {
        type: 'add',
        path: '{{ turbo.paths.root }}/packages/aplicacion/src/{{ nombre }}/caso-de-uso.ts',
        templateFile: 'templates/caso-de-uso.ts.hbs',
      },
      {
        type: 'add',
        path: '{{ turbo.paths.root }}/apps/api/src/{{ nombre }}/{{ nombre }}.controller.ts',
        templateFile: 'templates/controller.ts.hbs',
      },
      {
        type: 'add',
        path: '{{ turbo.paths.root }}/packages/aplicacion/src/{{ nombre }}/caso-de-uso.test.ts',
        templateFile: 'templates/test.ts.hbs',
      },
    ],
  });
}
