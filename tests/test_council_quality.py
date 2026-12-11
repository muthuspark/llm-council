import unittest
from unittest.mock import AsyncMock, patch
from backend import council


class CouncilQualityTests(unittest.IsolatedAsyncioTestCase):
    async def test_synthesis_uses_anonymous_labels_and_preserves_real_disagreement(self):
        answers = [
            {'model': 'elon-musk', 'response': 'Try a small online booking pilot.'},
            {'model': 'mahatma-gandhi', 'response': 'Keep a staffed option for people without internet.'},
        ]
        reviews = [{'model': 'charlie-munger', 'ranking': 'Access matters. FINAL RANKING:\n1. Response B\n2. Response A'}]
        with patch.object(council, 'query_model', new=AsyncMock(return_value={'content': 'Try both routes.'})) as query:
            result = await council.stage3_synthesize_final('How should we handle bookings?', answers, reviews)
        prompt = query.call_args.args[1][0]['content']
        self.assertIn('Response A:\nTry a small online booking pilot.', prompt)
        self.assertIn('Response B:\nKeep a staffed option', prompt)
        self.assertIn('Reviewer 1:', prompt)
        for identity in ['elon-musk', 'mahatma-gandhi', 'charlie-munger']:
            self.assertNotIn(identity, prompt)
        self.assertIn('Several models repeating a claim does not verify it', prompt)
        self.assertIn('Do not invent disagreement or consensus', prompt)
        self.assertIn('factual or creative question', prompt)
        self.assertIn('one proportionate next step', prompt)
        self.assertEqual(result['response'], 'Try both routes.')

    async def test_missing_reviews_are_reported_without_fabricating_review(self):
        with patch.object(council, 'query_model', new=AsyncMock(return_value={'content': 'Limited advice.'})) as query:
            await council.stage3_synthesize_final('Question', [{'model': 'marie-curie', 'response': 'Evidence is limited.'}], [])
        self.assertIn('No peer reviews were available', query.call_args.args[1][0]['content'])

    async def test_reviews_require_consequential_critiques_and_keep_ranking_contract(self):
        response = {'content': 'The plan needs an access test.\nFINAL RANKING:\n1. Response A'}
        with patch.object(council, 'query_models_parallel', new=AsyncMock(return_value={'marie-curie': response})) as query:
            reviews, mapping = await council.stage2_collect_rankings('Question', [{'model': 'elon-musk', 'response': 'Try a pilot.'}])
        prompt = query.call_args.args[1][0]['content']
        self.assertIn('most consequential weakness', prompt)
        self.assertIn('strongest argument against your own initial approach', prompt)
        self.assertIn('specific observation or test', prompt)
        self.assertNotIn('elon-musk', prompt)
        self.assertEqual(reviews[0]['parsed_ranking'], ['Response A'])
        self.assertEqual(mapping, {'Response A': 'elon-musk'})
