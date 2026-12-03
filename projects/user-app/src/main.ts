import { bootstrapApplication } from '@angular/platform-browser';
import { APP_CONFIG, loadAppConfig } from '@granary/shared';
import { appConfig } from './app/app.config';
import { App } from './app/app';

async function bootstrap() {
  const config = { backendOrigin: '' };
  await loadAppConfig(config);

  await bootstrapApplication(App, {
    ...appConfig,
    providers: [
      ...(appConfig.providers ?? []),
      { provide: APP_CONFIG, useValue: config },
    ],
  });
}

bootstrap().catch((err) => console.error(err));