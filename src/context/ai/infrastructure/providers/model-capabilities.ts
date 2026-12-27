import type { AiModelInfo } from 'src/context/ai/domain/types';

/**
 * Normaliza los campos de capacidades que exponen los distintos catálogos
 * (OpenCode/OpenRouter usan `capabilities`, `modalities` y `supported_parameters`).
 * Solo se marcan `true` las capacidades afirmadas explícitamente.
 */
export function supportsTools(model: any): boolean {
  const supported = model?.capabilities?.tools?.supported;
  if (typeof supported === 'boolean') return supported;
  if (typeof model?.capabilities?.tools === 'boolean') {
    return model.capabilities.tools;
  }
  if (Array.isArray(model?.supported_parameters)) {
    return model.supported_parameters.includes('tools');
  }
  return true;
}

export function supportsReasoning(model: any): boolean {
  const supported = model?.capabilities?.reasoning?.supported;
  if (typeof supported === 'boolean') return supported;
  if (typeof model?.capabilities?.reasoning === 'boolean') {
    return model.capabilities.reasoning;
  }
  const reasoning = model?.reasoning;
  if (typeof reasoning === 'boolean') return reasoning;
  if (typeof reasoning?.supported === 'boolean') return reasoning.supported;
  if (
    Array.isArray(model?.supported_parameters) &&
    model.supported_parameters.includes('reasoning')
  ) {
    return true;
  }
  return false;
}

export function supportsVision(model: any): boolean {
  const supported = model?.capabilities?.vision?.supported;
  if (typeof supported === 'boolean') return supported;
  if (typeof model?.capabilities?.vision === 'boolean') {
    return model.capabilities.vision;
  }
  const inputs = model?.modalities?.input;
  if (Array.isArray(inputs)) {
    return inputs.some((item) => /image|vision/i.test(String(item)));
  }
  const architectureModalities = model?.architecture?.input_modalities;
  if (Array.isArray(architectureModalities)) {
    return architectureModalities.some((item) =>
      /image|vision/i.test(String(item)),
    );
  }
  if (typeof model?.architecture?.modality === 'string') {
    return /image/i.test(model.architecture.modality);
  }
  return false;
}

export function modelCapabilities(
  model: any,
): Pick<AiModelInfo, 'supportsTools' | 'reasoning' | 'vision'> {
  return {
    supportsTools: supportsTools(model),
    ...(supportsReasoning(model) ? { reasoning: true } : {}),
    ...(supportsVision(model) ? { vision: true } : {}),
  };
}
