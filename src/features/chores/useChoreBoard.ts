import { useCallback } from 'react';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers, type HouseholdMember } from '../members/memberApi';
import {
    fetchChoreAssignments,
    fetchChoreDefinitions,
    fetchLatestProposal,
    type ChoreAssignment,
    type ChoreDefinition,
} from './choreApi';
import { fetchOneOffs, type OneOffChore } from './oneOffApi';

const NO_DEFINITIONS: ChoreDefinition[] = [];
const NO_ASSIGNMENTS: ChoreAssignment[] = [];
const NO_ONE_OFFS: OneOffChore[] = [];
const NO_MEMBERS: HouseholdMember[] = [];

export function useChoreBoard(householdId: string) {
    const load = useCallback(async () => {
        const [definitions, assignments, oneOffs, proposal, members, myPersonId] = await Promise.all([
            fetchChoreDefinitions(householdId),
            fetchChoreAssignments(householdId),
            fetchOneOffs(householdId),
            fetchLatestProposal(householdId),
            listHouseholdMembers(householdId),
            fetchMyPersonId(),
        ]);
        return { definitions, assignments, oneOffs, proposal, members, myPersonId };
    }, [householdId]);

    const { data, loading, error, refresh } = useAsyncData(['chores', householdId], load);

    return {
        definitions: data?.definitions ?? NO_DEFINITIONS,
        assignments: data?.assignments ?? NO_ASSIGNMENTS,
        oneOffs: data?.oneOffs ?? NO_ONE_OFFS,
        proposal: data?.proposal ?? null,
        members: data?.members ?? NO_MEMBERS,
        myPersonId: data?.myPersonId ?? null,
        loading,
        error,
        refresh,
    };
}

export type ChoreBoard = ReturnType<typeof useChoreBoard>;
