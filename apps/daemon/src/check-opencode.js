import { createOpencodeClient } from './opencode-client.js';

async function main() {
  const client = createOpencodeClient();
  console.log('== Lyra Phase 0: OpenCode API check ==');
  console.log('Base URL:', client.baseUrl);

  const info = await client.getInfo();
  console.log('\n[info]');
  console.log(JSON.stringify(info, null, 2));

  const models = await client.getModels();
  console.log('\n[models]');
  const modelList = Array.isArray(models) ? models : (models?.providers ?? []).flatMap((p) => p.models ?? []);
  console.log(`total: ${modelList.length}`);
  for (const model of modelList.slice(0, 8)) {
    const id = model.id || `${model.providerID}/${model.modelID}`;
    console.log(`  - ${id} (${model.name ?? 'unknown'})`);
  }

  const session = await client.createSession({ title: 'Lyra Phase 0 Validation' });
  console.log('\n[session.created]');
  console.log(JSON.stringify({ id: session?.id, title: session?.title }, null, 2));

  const promptResult = await client.promptSession(session.id, {
    text: 'Responde en una sola línea: ¿estás disponible para asistir en tareas del sistema?'
  });
  console.log('\n[prompt.result]');
  console.log(JSON.stringify(promptResult, null, 2));
}

main().catch((error) => {
  console.error('\n[error]', error?.stack || error?.message || String(error));
  process.exitCode = 1;
});
