import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/auth';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { listHouseholdMembers, type HouseholdMember } from '../members/memberApi';
import {
    fetchChoreAssignments,
    fetchChoreDefinitions,
    fetchLatestProposal,
    type ChoreAssignment,
    type ChoreDefinition,
    type ChoreSchedule,
} from './choreApi';

export function useChoreBoard(householdId: string) {
    const [definitions, setDefinitions] = useState<ChoreDefinition[]>([]);
    const [assignments, setAssignments] = useState<ChoreAssignment[]>([]);
    const [proposal, setProposal] = useState<ChoreSchedule | null>(null);
    const [members, setMembers] = useState<HouseholdMember[]>([]);
    const [myPersonId, setMyPersonId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        try {
            const [defs, assigns, latest, roster, me] = await Promise.all([
                fetchChoreDefinitions(householdId),
                fetchChoreAssignments(householdId),
                fetchLatestProposal(householdId),
                listHouseholdMembers(householdId),
                fetchMyPersonId(),
            ]);
            setDefinitions(defs);
            setAssignments(assigns);
            setProposal(latest);
            setMembers(roster);
            setMyPersonId(me);
            setError(null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [householdId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    return { definitions, assignments, proposal, members, myPersonId, loading, error, refresh };
}

export type ChoreBoard = ReturnType<typeof useChoreBoard>;
