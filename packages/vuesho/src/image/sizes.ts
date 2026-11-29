/** The widths of the screens that an image fills, the default `deviceSizes` of Next.js. */
export const DEVICE_SIZES = [640, 750, 828, 1080, 1200, 1920, 2048, 3840];

/**
 * The widths an optimizer serves below the screens, the default `imageSizes` of Next.js before version 16, which
 * Fumapress keeps.
 */
export const IMAGE_SIZES = [16, 32, 48, 64, 96, 128, 256, 384];

export const sortAscending = (widths: readonly number[]) => widths.toSorted((a, b) => a - b);
