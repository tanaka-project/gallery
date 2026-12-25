declare module 'virtual:changelog' {
  export type ChangelogSectionTitle = 'Added' | 'Improved' | 'Changed' | 'Fixed' | 'Removed'
  export interface ChangelogSection {
    title: ChangelogSectionTitle
    items: string[]
  }
  export interface ChangelogRelease {
    version: string
    date: string
    note: string
    sections: ChangelogSection[]
  }
  export const currentVersion: string
  export const releases: readonly ChangelogRelease[]
}
