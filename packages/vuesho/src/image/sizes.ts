export const DEVICE_SIZES = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];

export const IMAGE_SIZES = [16, 32, 48, 64, 96, 128, 256, 384];

export const sortAscending = (widths: readonly number[]) => widths.toSorted((a, b) => a - b);
