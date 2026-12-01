/**
 * TeksBadgesCard — child-facing card showing TEKS badges earned from paper
 * practice. Displays on the child dashboard so the child sees their paper
 * work counts toward mastery (motivation + visibility).
 *
 * Reads from /api/child/teks-badges (child's own data, no guardian check).
 */

import React, { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  Box,
  VStack,
  HStack,
  Heading,
  Text,
  Badge,
  SimpleGrid,
  Spinner,
  Progress,
  Icon,
  Tooltip,
} from '@chakra-ui/react';
import { FiAward, FiBookOpen, FiFileText } from 'react-icons/fi';

interface TeksBadgesCardProps {
  /** Optional override; defaults to the logged-in child's session user id. */
  childId?: string;
}

interface BadgeItem {
  code: string;
  title: string;
  progress: number;
  proficiency: string;
  sources: { digital: boolean; paper: boolean };
  paper: { items: number; correct: number } | null;
}

interface Strand {
  name: string;
  standards: BadgeItem[];
}

export default function TeksBadgesCard({ childId: propChildId }: TeksBadgesCardProps) {
  const { data: session } = useSession();
  const childId = propChildId || (session?.user as { id?: string } | undefined)?.id || '';
  const [strands, setStrands] = useState<Strand[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!childId) return;
    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch(`/api/child/teks-badges?childId=${childId}`);
        const data = await resp.json();
        if (!cancelled && resp.ok) setStrands(data.strands || []);
      } catch {
        // non-fatal
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [childId]);

  if (loading) {
    return (
      <Box p={4} borderRadius="lg" bg="white" shadow="sm">
        <Spinner size="sm" />
      </Box>
    );
  }

  // Flatten to badges: only show standards with paper evidence (paper badges)
  const paperBadges = strands.flatMap((s) =>
    s.standards.filter((st) => st.sources.paper).map((st) => ({ ...st, strand: s.name })),
  );

  if (paperBadges.length === 0) {
    return (
      <Box p={4} borderRadius="lg" bg="white" shadow="sm">
        <VStack spacing={2} textAlign="center">
          <Icon as={FiAward} color="purple.300" boxSize={8} />
          <Heading size="sm">Paper Practice Badges</Heading>
          <Text fontSize="sm" color="gray.500">
            When your parent uploads a photo of your worksheet, your TEKS badges will appear here!
          </Text>
        </VStack>
      </Box>
    );
  }

  const masteredCount = paperBadges.filter((b) => b.progress >= 80).length;

  return (
    <Box p={4} borderRadius="lg" bg="white" shadow="sm">
      <VStack spacing={3} align="stretch">
        <HStack justify="space-between">
          <HStack>
            <Icon as={FiAward} color="purple.400" />
            <Heading size="sm">Paper Practice Badges</Heading>
          </HStack>
          <Badge colorScheme="purple">{masteredCount} mastered</Badge>
        </HStack>
        <SimpleGrid columns={2} spacing={2}>
          {paperBadges.slice(0, 8).map((b) => (
            <Tooltip key={b.code} label={`${b.title} (${b.strand})`} hasArrow>
              <Box p={2} borderRadius="md" bg={b.progress >= 80 ? 'purple.50' : 'gray.50'} cursor="help">
                <HStack justify="space-between" mb={1}>
                  <Badge colorScheme="purple" variant="outline" fontSize="xs">{b.code}</Badge>
                  {b.sources.digital && b.sources.paper ? (
                    <Icon as={FiBookOpen} color="purple.400" boxSize={3} />
                  ) : (
                    <Icon as={FiFileText} color="green.400" boxSize={3} />
                  )}
                </HStack>
                <Progress
                  value={b.progress}
                  size="xs"
                  colorScheme={b.progress >= 80 ? 'purple' : 'green'}
                  borderRadius="sm"
                />
                {b.paper && (
                  <Text fontSize="xs" color="gray.400" mt={1}>
                    {b.paper.correct}/{b.paper.items} ✓
                  </Text>
                )}
              </Box>
            </Tooltip>
          ))}
        </SimpleGrid>
        {paperBadges.length > 8 && (
          <Text fontSize="xs" color="gray.400" textAlign="center">
            +{paperBadges.length - 8} more
          </Text>
        )}
      </VStack>
    </Box>
  );
}
