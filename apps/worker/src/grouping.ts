import { isDefined } from 'remeda';

export type KeyedItem = { id: string; keys: string[] };

/** A key already stored, and the record it belongs to. */
export type StoredKey = { key: string; ownerId: string; ownerCreatedAt: Date };

export type KeyGroup = {
    ids: string[];
    keys: string[];
    /** The oldest stored record the group shares a key with, or none for a new record. */
    ownerId?: string;
    /** The other stored records it shares a key with: the group joins them up into ownerId. */
    mergedOwnerIds: string[];
};

/**
 * Groups items that share a key, directly or through other items or stored records.
 * A group goes to the oldest record among those it touches, so a record keeps its id as items join it.
 * Every item needs at least one key.
 */
export const groupByKeys = (items: readonly KeyedItem[], storedKeys: readonly StoredKey[]): KeyGroup[] => {
    const parent = new Map<string, string>();
    const root = (node: string): string => {
        const next = parent.get(node);
        if (!isDefined(next) || next === node) return node;
        const found = root(next);
        parent.set(node, found);
        return found;
    };
    const join = (a: string, b: string) => {
        const [rootA, rootB] = [root(a), root(b)];
        if (rootA !== rootB) parent.set(rootA, rootB);
    };

    // owners get a prefix no key has, so an owner id can't be mistaken for a key
    for (const { keys } of items) for (const key of keys) join(keys[0]!, key);
    for (const { key, ownerId } of storedKeys) join(key, `\0owner:${ownerId}`);

    type Group = { ids: string[]; keys: Set<string>; owners: Map<string, Date> };
    const groups = new Map<string, Group>();
    for (const { id, keys } of items) {
        const groupRoot = root(keys[0]!);
        const group: Group = groups.get(groupRoot) ?? { ids: [], keys: new Set(), owners: new Map() };
        group.ids.push(id);
        for (const key of keys) group.keys.add(key);
        groups.set(groupRoot, group);
    }
    for (const { key, ownerId, ownerCreatedAt } of storedKeys) {
        groups.get(root(key))?.owners.set(ownerId, ownerCreatedAt);
    }

    return [...groups.values()].map(({ ids, keys, owners }) => {
        const [oldest, ...others] = [...owners.entries()]
            .sort(([idA, createdA], [idB, createdB]) => createdA.getTime() - createdB.getTime() || idA.localeCompare(idB))
            .map(([ownerId]) => ownerId);
        return { ids, keys: [...keys], ownerId: oldest, mergedOwnerIds: others };
    });
};
